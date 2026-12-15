# Cross Chat

Cross Chat is a real-time team chat app: public channels, direct messages, message edit and `@` tags, search over conversations you belong to, unread counters and in-app toasts, and live updates over WebSockets.

## Stack

| Layer | Choice |
| --- | --- |
| Web | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS |
| API | FastAPI, Pydantic v2 |
| Database | MongoDB (`cross_chat`) |
| Sessions, cache, pub/sub | Redis |
| Passwords | argon2id |
| Dev stack | Docker Compose (`compose.yml`) |

## How to run

### Prerequisites

- Docker and Docker Compose

### Start the development stack

```bash
docker compose up -d --build
```

| Service | URL / port |
| --- | --- |
| Web | http://localhost:3000 |
| API | http://localhost:8000 (`/health`, OpenAPI at `/docs`) |
| MongoDB | `localhost:27017` (database `cross_chat`) |
| Redis | `localhost:6379` (database `0`) |

Create an account on the signup page, then create or join channels and start DMs. The API creates indexes on startup.

Stop with:

```bash
docker compose down
```

### Tests

Backend (runs inside the API container against database `cross_test` and Redis db `15`):

```bash
docker compose exec -T api python -m pytest -q
```

Frontend unit tests (from `frontend/`):

```bash
cd frontend && npm test
```

End-to-end (own stack on ports 3001 / 8001, database `cross_e2e`, Redis db `1`; wiped before each run):

```bash
cd frontend && npm run test:e2e
```

## System design

### Architecture

```mermaid
flowchart LR
  Browser["Browser"]
  Web["Next.js<br/>:3000"]
  API["FastAPI<br/>:8000"]
  Mongo["MongoDB<br/>cross_chat"]
  Redis["Redis<br/>sessions · cache · pub/sub"]

  Browser -->|"HTTP (cookie sid)"| Web
  Web -->|"HTTP /api proxy"| API
  Browser -->|"WebSocket /api/ws"| API
  API --> Mongo
  API --> Redis
  Redis -.->|"pub/sub fan-out"| API
```

- The browser talks to Next.js for pages and to the API for JSON and the WebSocket.
- FastAPI is the only writer to MongoDB and Redis. It owns auth, membership, messages, search, and live events.
- Redis holds the session, short-lived caches, and pub/sub so every API process can fan out events to open sockets.

### Main pieces

| Piece | Role |
| --- | --- |
| `frontend/` | Signup/login, chat shell, sidebar, composer, toasts, search panel; Vitest + Playwright |
| `app/` | FastAPI routers and services under `/api` |
| `compose.yml` | `mongo`, `redis`, `api`, `web`; optional `api-e2e` / `web-e2e` behind profile `e2e` |
| `docs/specs/` | Specs, plans, and tasks for each change |

### Data model (MongoDB)

| Collection | Purpose |
| --- | --- |
| `users` | `username` and `email` (stored lowercase only), `password_hash`, `created_at` |
| `conversations` | Channels (`type: channel`, `name` as typed, `visibility`) or DMs (`type: dm`, `pair_key`); shared `last_seq` |
| `memberships` | Who belongs to a conversation; `last_read_seq` for unread counts |
| `messages` | Per-conversation `seq`, author, text, mentions, edit flag |

Channel names stay as typed but are unique ignoring case (collation index). Usernames and emails are unique on their own fields.

### Redis

| Use | Pattern |
| --- | --- |
| Session | `session:{sid}` → user id (sliding idle TTL; cookie `sid` is HttpOnly, SameSite=Lax) |
| Cache | Membership set per user; channel directory list |
| Login throttle | `loginfail:{ip}:{username}` |
| Pub/sub | `conv:{id}` (conversation events), `user:{id}` (membership, DM created, session revoked, read updates) |

### Auth and access

- Signup stores username + email + password; login is by username (case-insensitive) and password.
- Email is never shown to other users.
- You must join a channel before reading or posting. DMs cannot be left.
- Mutating HTTP and the WebSocket handshake check `Origin` against `ALLOWED_ORIGINS`.

### Live messages

1. Client `POST /api/conversations/{id}/messages`.
2. API validates membership, assigns the next `seq` (`$inc` on `last_seq`), writes the message to MongoDB.
3. API publishes `message.created` on Redis `conv:{id}`.
4. Each API process subscribed for that conversation pushes the event to its WebSocket clients.
5. Other clients append the message (or show unread / toast if that conversation is not open).

Edits publish `message.updated`. Join/leave, new DMs, and `read.updated` use the same pub/sub paths. The database is the source of truth; if publish fails after a write, the HTTP call still succeeds and clients catch up on reconnect.

### Unread

- Each membership stores `last_read_seq`.
- Channel and DM lists include `unread_count` (messages after that seq from other people, capped at 100).
- Opening a conversation while the tab is visible posts `POST /api/conversations/{id}/read` and clears the badge; other tabs get `read.updated`.

### API surface (summary)

All routes are under `/api`. Notable groups:

- **Auth:** signup, login, logout, me
- **Channels:** list, create, get, join, leave, members (for `@` tags)
- **DMs:** list, start/reuse
- **Messages:** page (`skip` / `limit` / `as_of`), create, edit
- **Read:** mark conversation read
- **Search:** text search over joined channels and own DMs
- **WebSocket:** `/api/ws` for live events

Full route and Redis-key detail lives in [`docs/specs/chat-app/plan.md`](docs/specs/chat-app/plan.md).

## Project docs

Change history and acceptance criteria are under [`docs/specs/`](docs/specs/). Project decisions and goals are logged in [`.cursor/context.md`](.cursor/context.md).
