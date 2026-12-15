# Chat app: plan

Implements `spec.md`. The numbers in "Proves" refer to its acceptance criteria.

## Stack

| Concern | Choice |
|---|---|
| API | FastAPI, Pydantic v2, `pydantic-settings` |
| Database | MongoDB through the async PyMongo driver (`AsyncMongoClient`) |
| Cache, sessions, pub/sub | Redis through `redis.asyncio` |
| Passwords | `argon2-cffi` (argon2id) |
| Email validation | `pydantic[email]` (`EmailStr`) |
| Realtime | FastAPI WebSocket endpoint, Redis pub/sub fan-out |
| Frontend | Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, `lucide-react` icons |
| Backend tests | `pytest`, Starlette `TestClient` (including `websocket_connect`), real Mongo and Redis from Docker |
| Frontend tests | Vitest and React Testing Library, then Playwright for end-to-end flows |

Departures from the existing rule files, to be recorded as Decisions when implementation starts:
- Handlers are `async def`, not sync. The old rule chose sync because it used sync `psycopg`. WebSockets and Redis pub/sub need async, and one style is easier to keep consistent than a mix.
- The two payment-specific rule files (`fastapi-pydantic.mdc`, `nextjs-frontend.mdc`) are rewritten for this app. `compose.yml` and the Dockerfile also lose Postgres and the worker.

## Data model

MongoDB database `cross_chat`. Time fields are UTC `datetime`.

**`users`**
- `_id`, `username`, `email`, `password_hash`, `created_at`. Usernames and emails are stored in lowercase only.
- Unique indexes on `username` and `email`.

**`conversations`** (channels and direct conversations share one collection, so access, messages, and search work the same for both)
- `_id`, `type` (`"channel"` or `"dm"`), `created_at`, `last_seq` (counter used to number messages)
- Channels only: `name` (as typed), `visibility` (`"public"`), `created_by`
- Direct conversations only: `pair_key` (the two user ids, sorted, joined with `:`)
- Partial unique index on `name` with a case-insensitive collation where `type = "channel"`. Partial unique index on `pair_key` where `type = "dm"`.

**`memberships`**
- `conversation_id`, `user_id`, `joined_at`
- Unique index on (`conversation_id`, `user_id`), plus an index on `user_id`.
- A membership row means the user can view and post. Joining inserts one, leaving deletes it. Direct conversations get both rows when created and the rows are never deleted.
- Chosen over a members array on the channel document because membership lookups by user (channel list, search scope) are frequent and a channel could have many members.

**`messages`**
- `_id`, `conversation_id`, `seq`, `author_id`, `author_username`, `text`, `mentions` (list of `{user_id, username}`), `created_at`, `updated_at`, `edited` (bool)
- Unique index on (`conversation_id`, `seq`). This index serves paging.
- Text index on `text` for search.
- `seq` is assigned with an atomic `$inc` on `conversations.last_seq`. It gives each conversation a gap-free, strictly increasing order that does not depend on clocks. Display order is `seq` descending, which equals created-date order. Edits never change `seq`.
- Usernames cannot change, so storing `author_username` and mention usernames in the message is safe and avoids lookups.

## Redis

| Key | Value | Lifetime |
|---|---|---|
| `session:{sid}` | user id (the sid is `secrets.token_urlsafe(32)`) | sliding idle TTL, default 8 hours, set by `SESSION_IDLE_TTL_SECONDS` |
| `cache:memberships:{user_id}` | set of conversation ids the user belongs to | 5 minutes, deleted on join, leave, or DM creation |
| `cache:channel_directory` | JSON list of all channels (id, name, visibility) | 60 seconds, deleted when a channel is created |
| `loginfail:{ip}:{username}` | counter | 15 minutes |
| pub/sub `conv:{id}` | message and membership events for one conversation | n/a |
| pub/sub `user:{id}` | events for one user: they joined or left (so their live subscriptions change), a DM was started with them, their session was revoked | n/a |

Cache entries are always read through the database on a miss. Cache invalidation is tested.

## Sessions and security

- Cookie `sid`: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when `COOKIE_SECURE=true` (on outside development).
- Every authenticated request reads the cookie, looks up `session:{sid}`, and refreshes the TTL. No session means 401 and the frontend goes to login. Logout deletes the key and publishes `session.revoked` so open sockets close.
- Login compares against a dummy hash when the username does not exist, so timing and the error message do not reveal which part was wrong.
- Login throttling: after 5 failed attempts per IP and username in 15 minutes the API returns 429. This is an addition beyond the spec's behavior, kept small. Tell me if you want it removed.
- Mutating requests and the WebSocket handshake check the `Origin` header against `ALLOWED_ORIGINS` (CSRF defense on top of `SameSite=Lax`).
- Email is returned only by `GET /api/auth/me` for the user themself. Other users' responses contain only `id` and `username`.
- Message text is stored as plain text and rendered as text in React (no `dangerouslySetInnerHTML`), so there is no HTML injection. Mongo operators in user input are not possible because requests are validated into typed models, and the search string is passed to `$text` as a value.
- Secrets and password hashes are never logged or returned.

## API

All routes are under `/api`. Errors use `HTTPException` with a plain `detail` string: 401 not logged in, 403 not a member or not the author, 404 unknown, 409 duplicates, 422 validation, 429 throttled.

| Route | Purpose |
|---|---|
| `GET /config` | Returns limits (message max length, page size) so the UI uses one source |
| `POST /auth/signup` | Create account, start session, 201 |
| `POST /auth/login` | Start session |
| `POST /auth/logout` | End session, 204 |
| `GET /auth/me` | Current user (with email), or 401 |
| `GET /users?q=` | Username prefix search for starting a DM (id and username only, max 10) |
| `GET /channels` | `{joined: [...], others: [...]}`, each sorted by name |
| `POST /channels` | Create channel, creator becomes member, 201 |
| `GET /channels/{id}` | Name, visibility, and `is_member`. Never messages |
| `POST /channels/{id}/join` and `/leave` | Idempotent, 204 |
| `GET /channels/{id}/members?q=` | Members by username prefix, for tag suggestions. Members only |
| `GET /dms` | The user's direct conversations with the other user |
| `POST /dms` | `{user_id}` start or reuse a DM, rejects talking to yourself |
| `GET /conversations/{id}/messages?skip&limit&as_of` | Newest first, members only |
| `POST /conversations/{id}/messages` | `{text, mentions}`, 201 |
| `PATCH /conversations/{id}/messages/{message_id}` | `{text, mentions}`, author only |
| `GET /search?q=&skip&limit` | Text search within the user's conversations |
| `WS /ws` | Live events |

Design details:

- **Paging with skip and limit.** The first request omits `as_of`. The response includes `as_of` (the newest `seq` at that moment), `has_more`, and the items newest first. Later pages send the same `as_of` with a larger `skip`. The server only counts messages with `seq <= as_of`, so messages arriving during scrolling cannot shift the offsets and cause duplicates or gaps. New messages reach the client through the WebSocket instead. Default `limit` is 30, maximum 100. If very deep histories become slow, a cursor on `seq` is a drop-in replacement later.
- **Tags.** The client sends the chosen user ids from the tag picker as `mentions`. The server checks each is a member of the channel, that the text contains `@username` for it, and that DMs have no mentions (422 otherwise). Rendering highlights those `@username` tokens in the tag color. Mentions are stored on the message and not touched when users leave.
- **Message validation.** Text is trimmed for the emptiness check only (the stored text is kept as typed apart from trailing whitespace). A single shared function enforces non-empty and `MESSAGE_MAX_LENGTH` (default 4000) for posting and editing.
- **Edit.** Updates `text`, `mentions`, `updated_at`, and sets `edited = true`. `created_at` and `seq` are untouched.
- **Search.** The user's conversation ids come from the cached membership set. The query is `$text` on `text` with `conversation_id in ids`, sorted by text score then `seq` descending, with skip and limit. Each result carries the conversation id, name or other user, author, date, and text.
- **Known limit of Mongo text search.** It matches whole words (with stemming), not partial words. Searching `deplo` will not match `deploy`. This is a Mongo limit, not a bug. If partial matching is needed later, a search engine can be added behind the same endpoint. Tell me if whole-word search is not acceptable for v1.
- **Events over WebSocket.** On connect the server validates the cookie and `Origin`, loads the user's conversation ids, and subscribes to `user:{id}` and each `conv:{id}`. The client does not choose what to subscribe to, so access is enforced by the server. Events: `message.created`, `message.updated`, `member.joined`, `member.left`, `dm.created`. Join and leave events on `user:{id}` update that connection's subscriptions. The server closes the socket with code 4401 if the session is gone (checked every 30 seconds and on `session.revoked`). If Redis publishing fails after a database write, the API request still succeeds and the error is logged, because the database is the source of truth and clients reload on reconnect.

## Backend files

```
app/main.py                 lifespan (connect, create indexes), routers, /health
app/config.py               Settings
app/db.py                   Mongo client, collections, ensure_indexes
app/redis_client.py         Redis client
app/security.py             hash/verify password, dummy hash
app/sessions.py             create/get/delete session, cookie helpers
app/deps.py                 current_user, origin check, member checks
app/schemas.py              Pydantic request and response models
app/services/messages.py    validate, create, edit, page, seq assignment
app/services/membership.py  join, leave, cached membership ids
app/services/events.py      publish helpers
app/routers/{auth,users,channels,dms,messages,search,config,ws}.py
requirements.txt
tests/conftest.py           app, clean Mongo and Redis per test, user helpers
tests/test_*.py             one file per area below
```

## Frontend files

```
frontend/package.json, tsconfig.json, next.config.ts (rewrites /api to API_URL), tailwind config
frontend/middleware.ts                 no session cookie sends the visitor to /login
frontend/app/layout.tsx, globals.css   fonts, design tokens
frontend/app/(auth)/login/page.tsx, signup/page.tsx
frontend/app/(chat)/layout.tsx         verifies the session with /api/auth/me, renders the shell
frontend/app/(chat)/chat/page.tsx      empty state
frontend/app/(chat)/chat/[id]/page.tsx conversation view
frontend/lib/api.ts                    typed fetch helpers
frontend/lib/socket.ts                 WebSocket hook with reconnect, backoff, and refetch on reconnect
frontend/components/                   Sidebar, ChannelList, DmList, CreateChannelDialog, MessageList, MessageItem,
                                       Composer, MentionPicker, SearchPanel, Avatar, EmptyState
frontend/lib/mentions.ts               splits message text into plain and tag parts
```

The chat view is mostly client components, because scrolling, paging, sockets, and the composer are interactive. The `(chat)` layout stays a server component that checks the session. This is a justified exception to "prefer server components" in the rules.

UI direction: dark slate sidebar with the channel and DM lists, a light message pane, indigo accent, Inter font, initials avatars with a color from the username, day separators, relative and absolute timestamps on hover, "(edited)" label, tags as a colored chip, hover actions on a message (edit for your own), sticky composer with character counter, keyboard shortcut to send, skeleton loaders, empty states, and error toasts. Under 768px the sidebar becomes a slide-over drawer.

Scrolling behavior:
- Opens at the bottom.
- A sentinel at the top triggers the next page. The scroll position is preserved after older messages are prepended.
- If the user is near the bottom, a new message keeps the view pinned. Otherwise a "New messages" pill appears.
- Duplicates are removed by `seq`. A gap in `seq` after reconnect triggers a refetch of the latest page.

## Docker

`compose.yml` becomes: `mongo` (official image, healthcheck), `redis` (with healthcheck), `api` (reload, depends on both being healthy), `web`. Postgres, the worker, and payment env vars are removed. The API Dockerfile copies `requirements.txt` and `app`. Tests run with `docker compose run --rm api pytest`, using the database `cross_test` and Redis db 15 so dev data is untouched.

## How tests prove the criteria

Each backend test file uses the real Mongo and Redis. Every test starts from an empty test database and Redis.

| File | Proves |
|---|---|
| `test_auth.py` | 1 to 7: signup rules (username, email, password, case-insensitive duplicates), generic login error, throttling, `me` without a cookie returns 401, logout invalidates the old cookie, a session key that is deleted or expired is rejected, email absent from other users' responses |
| `test_channels.py` | 8 to 15: create (creator is member), duplicate name, join, leave, rejoin sees history, list order, visibility is `public`, non-member gets name and no messages (403 on messages and posting) |
| `test_messages.py` | 16, 20 to 23: equal created and updated on create, edit by author only, created date and position unchanged, edited flag, empty, whitespace and 4001-character rejections, mentions valid, unknown or non-member rejected, tags stay after the tagged user leaves, config limit is the single source |
| `test_paging.py` | 17 to 19: ordering, `skip` and `limit`, `has_more`, and that posting messages between page requests (using `as_of`) produces no duplicates or gaps |
| `test_dm.py` | 24, 25: same conversation from both sides, a third user gets 404, no mentions, no leave, no self-DM |
| `test_search.py` | 26, 27: whole-word match, only joined channels and own DMs, hidden after leaving and back after rejoining, results carry the conversation |
| `test_realtime.py` | 28: a second user's socket receives created, updated, joined, and left events, an outsider receives nothing, unauthenticated or wrong-origin handshake is refused, a socket closes after logout |
| `test_cache.py` | The membership cache is rebuilt after join, leave, and DM creation, and the directory cache after channel creation |

Frontend tests (Vitest and React Testing Library):
- `mentions.ts` splitting.
- The `MessageList` pager: prepend keeps position, loading and end-of-history states, dedupe by `seq`, the new-messages pill.
- `Composer`: validation and character counter, mention picker.
- The `Sidebar` group order.

Playwright end-to-end, against the full Docker stack, covers criteria 1, 3, 6, 8 to 12, 16, 20, 23, 26, and 28, including a two-browser-context live message test. Criterion 29 (professional look) is checked by me with screenshots of the main states, and by your review.

## Checks before declaring done

Validation, security, error handling, database behavior (unique indexes, concurrent signups and channel creation, idempotent join and leave), and consistency with the surrounding code, as listed in the workflow rule.

## Risks

- Concurrent first messages: `seq` is assigned atomically, but a crash between assigning `seq` and inserting leaves a gap in the numbers. Gaps are harmless for ordering and paging but would trigger an unnecessary refetch in the client. Accepted.
- The per-connection Redis subscription is simple but each socket holds a Redis connection. Fine for this size. A shared per-process subscriber is the next step if needed.
- Cookie sharing between the web port and the API port during local development works because cookies are not port-specific. Production needs the web and API behind one origin or an adjusted `ALLOWED_ORIGINS` and cookie domain.
