# Chat app: tasks

Implementation starts only after you explicitly confirm. Each behavior starts with a failing test, then the minimum code, then a re-run. "Fail" means the test fails for the expected reason (missing route or behavior), not an import or setup error.

## Phase 0: Scaffolding (no behavior)

- [x] Rewrite `.cursor/rules/fastapi-pydantic.mdc` and `.cursor/rules/nextjs-frontend.mdc` for the chat stack. Log the async-handler decision in `.cursor/context.md`.
- [x] Replace `compose.yml` services: `mongo` and `redis` with healthchecks, `api`, `web`. Remove Postgres, the worker, and payment env vars.
- [x] Add `requirements.txt`, `app/config.py`, `app/db.py`, `app/redis_client.py`, a minimal `app/main.py` with `/health`, and the Dockerfile adjustments.
- [x] Add `tests/conftest.py`: `TestClient`, per-test clean `cross_test` database and Redis db 15, a helper to sign up users and send requests with a chosen user's cookie.
- [x] Confirm `docker compose run --rm api pytest` runs with a trivial `/health` test passing.

## Phase 1: Accounts and sessions (criteria 1 to 7)

- [x] Test: signup with valid username, email, and password returns 201, sets an `HttpOnly` cookie, and `GET /auth/me` returns the user. Fail, then implement `users` collection, `security.py`, `sessions.py`, `POST /auth/signup`, `GET /auth/me`.
- [x] Test: signup rejects a taken username, a taken email, differing only by case, a bad username, a malformed email, and a password under 8 or over 128 characters. Fail, then implement validation and unique indexes (409 and 422).
- [x] Test: login success, and the same generic error for a wrong password and an unknown username. Fail, then implement `POST /auth/login` with the dummy-hash comparison.
- [x] Test: 5 failed logins return 429. Fail, then implement the Redis counter.
- [x] Test: `GET /auth/me` without a cookie returns 401, after logout the old cookie returns 401, a deleted or expired session key returns 401, and activity refreshes the TTL. Fail, then implement logout, the sliding TTL, and `current_user`.
- [x] Test: the email never appears in responses about other users, and cross-origin mutating requests are refused. Fail, then implement the `Origin` check and response models.

## Phase 2: Channels and membership (criteria 8 to 15)

- [x] Test: create a channel makes the creator a member, stores `visibility = "public"`, and returns 201. Fail, then implement `conversations` and `memberships`, `POST /channels`.
- [x] Test: duplicate name (case-insensitive) gives 409, and names outside 1 to 80 characters give 422. Fail, then implement.
- [x] Test: `GET /channels` returns joined first, then others, and `GET /channels/{id}` shows `is_member`. Fail, then implement with the membership cache and directory cache.
- [x] Test: join and leave are idempotent, rejoin works, and the cache is invalidated each time. Fail, then implement `membership.py`.
- [x] Test: a non-member gets 403 on reading and posting messages, and a leaver loses access immediately. Fail, then implement the member guard (shared with the messages routes).

## Phase 3: Messages (criteria 16, 20 to 23)

- [x] Test: a member posts a message, and `created_at == updated_at`, `edited` is false, and `seq` increases by one per message. Fail, then implement `messages.py` with the atomic `seq`.
- [x] Test: empty, whitespace-only, and over-limit messages return 422, the limit comes from settings, and `GET /config` exposes it. Fail, then implement the shared validator and `/config`.
- [x] Test: only the author can edit (403 for others), `updated_at` moves, `created_at` and `seq` stay, `edited` becomes true, and a user who left cannot edit. Fail, then implement `PATCH`.
- [x] Test: tags: valid member tag is stored, unknown or non-member tag gives 422, the text must contain `@username`, edit can add or remove tags, and tags stay after the tagged user leaves. Fail, then implement mention validation and `GET /channels/{id}/members`.

## Phase 4: Paging (criteria 17 to 19, server side)

- [x] Test: newest-first order, `limit`, `skip`, `has_more`, and `as_of` in the first response. Fail, then implement `GET /conversations/{id}/messages`.
- [x] Test: posting messages between page requests, using `as_of`, returns no duplicates and no gaps. Fail, then implement the `seq <= as_of` bound.
- [x] Test: `limit` above 100 gets 422 and negative `skip` gets 422. Fail, then implement.

## Phase 5: Direct messages (criteria 24, 25)

- [x] Test: `POST /dms` creates or reuses one conversation from either side, both users are members, and a self-DM gives 422. Fail, then implement `pair_key` upsert and `GET /dms`, `GET /users?q=`.
- [x] Test: a third user gets 404 on that DM, mentions give 422, and leave gives 403 or 404. Fail, then implement.
- [x] Test: DM messages page, edit, and respect the length limit like channel messages. Fail, then fix any gap.

## Phase 6: Search (criteria 26, 27)

- [x] Test: a whole-word match returns only messages in joined channels and own DMs, not other channels or other people's DMs. Fail, then implement the text index and `GET /search`.
- [x] Test: results disappear after leaving and reappear after rejoining, empty `q` returns an empty list, and results include the conversation info. Fail, then implement.

## Phase 7: Realtime (criterion 28)

- [x] Test: unauthenticated or wrong-origin `WS /ws` is refused. Fail, then implement the handshake checks.
- [x] Test: a member's socket receives `message.created` and `message.updated`, and an outsider's does not. Fail, then implement `events.py` and the socket loop.
- [x] Test: `member.joined` and `member.left` events arrive, and a user who joins starts receiving that channel's events without reconnecting. Fail, then implement the `user:{id}` subscription updates.
- [x] Test: a DM started with a user pushes `dm.created` to their socket. Fail, then implement.
- [x] Test: the socket closes with 4401 after logout and after the session key is deleted. Fail, then implement the revoke and 30-second validity check.
- [x] Test: a Redis publish failure does not fail the API request. Fail, then implement the logged fallback.

## Phase 8: Frontend foundation

- [x] Set up Next.js, TypeScript, Tailwind, Vitest, and React Testing Library, and update the web Dockerfile if needed. Confirm `npm test` runs.
- [x] Test: `mentions.ts` splits text into plain and tag parts, and ignores `@name` that is not in the message's mentions. Fail, then implement.
- [x] Test: `middleware.ts` redirects without a cookie. Fail, then implement.
- [x] Test: login and signup forms show field errors and the generic login error, and submit to the API. Fail, then build the `(auth)` pages.
- [x] Build `(chat)` layout with the session check and logout. Test: logout calls the API and returns to `/login`.

## Phase 9: Frontend chat

- [x] Test: the sidebar lists joined channels, then others, with DMs, and the create-channel dialog validates the name. Fail, then build `Sidebar`, `ChannelList`, `DmList`, `CreateChannelDialog`.
- [x] Test: a non-member channel shows the name and a Join button only. Fail, then build the join view, and add Leave to the channel header.
- [x] Test: `MessageList` opens at the bottom, shows a loading indicator and end-of-history, keeps scroll position after older messages load, dedupes by `seq`, and shows the new-messages pill. Fail, then implement.
- [x] Test: `Composer` blocks empty and over-limit text and keeps the text on a server error, shows the counter, and the mention picker inserts `@username` only in channels, not DMs. Fail, then implement.
- [x] Test: an own message can be edited inline and shows "(edited)", and others' messages offer no edit. Fail, then implement.
- [x] Test: the socket hook applies created, updated, joined, and left events, reconnects with backoff, and refetches after a reconnect gap. Fail, then implement `lib/socket.ts`.
- [x] Test: `SearchPanel` shows results, empty state, and opens the matching conversation. Fail, then implement.
- [x] Polish pass for the professional look: design tokens, avatars, day separators, timestamps, skeletons, empty and error states, toasts, and the mobile drawer. Capture screenshots of each main state for your review.

## Phase 10: End to end and finish

- [x] Playwright against the Docker stack: signup, create and join a channel, post, edit, tag, page older messages, search, leave, logout, and a two-browser live message.
- [x] Run the finish check: validation, security (cookies, origin check, email exposure, throttling), error handling, database behavior (indexes, idempotency, concurrent creates), and consistency.
- [x] Converge: compare `spec.md` criteria with passing tests, tick this file, move the chat app from Future goals to Completed goals in `.cursor/context.md`, and re-read it.
