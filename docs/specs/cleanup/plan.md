# Plan: cleanup

No new features, API changes, or data model changes.

## 1. One reload per action (criterion 1)

Today the acting tab reloads the lists itself, and then the live event the server sends (`membership.changed`, `dm.created`) reloads them again.

Approach: keep the explicit reload, because the screen needs the new channel before it navigates to it. Change how the live event is handled in `frontend/components/ChatProvider.tsx`:

- When `membership.changed` or `dm.created` arrives, wait a short moment (150 ms), then check whether the current lists already reflect the event (the conversation is in the user's lists for `joined: true` or a DM, and absent for `joined: false`). If they do, do nothing. If they do not (for example the change came from the user's other tab), reload once.
- Reconnect still reloads once (`onOpen`), because events may have been missed.
- Pending timers are cleared on unmount and coalesced, so a burst of events causes one check.

Files: `frontend/components/ChatProvider.tsx` only. `ChatShell.tsx` and `ConversationView.tsx` keep their explicit reload.

## 2. Calmer tag lookup (criterion 2)

`frontend/components/Composer.tsx`: wait 200 ms after the last change to the typed `@name` before calling `GET /channels/{id}/members`. The existing request-id guard stays, so an old answer never replaces a newer one. Existing Composer tests that expect suggestions at once are updated to advance the timers.

## 3. Stable dev API (criterion 3)

`Dockerfile`: add `--reload-dir app` to the `uvicorn` command. Only code under `app/` restarts the server.

## 4. Isolated end-to-end tests (criteria 4 and 5)

A second, opt-in stack under a Compose profile named `e2e`, next to the dev stack:

| Service | Purpose | Key settings |
| --- | --- | --- |
| `api-e2e` | API for the tests | port `8001`, `MONGO_DB=cross_e2e`, Redis database 1, `ALLOWED_ORIGINS=http://localhost:3001` |
| `web-e2e` | Web for the tests | port `3001`, `API_URL=http://api-e2e:8000`, `NEXT_PUBLIC_WS_URL=ws://localhost:8001/api/ws`, its own build folder (`NEXT_DIST_DIR=.next-e2e`) so two dev servers do not fight over `.next` |

Both share the existing Mongo and Redis containers and the same images.

- `frontend/next.config.ts`: `distDir` comes from `NEXT_DIST_DIR`, default `.next`.
- `frontend/playwright.config.ts`: default `baseURL` becomes `http://localhost:3001`, and a `globalSetup` is added.
- `frontend/e2e/global-setup.ts` (new): empties every collection in `cross_e2e` (keeping indexes) and flushes Redis database 1, using `docker compose exec`. It never touches `cross_chat` or Redis database 0.
- `frontend/package.json`: `test:e2e` first starts the profile (`docker compose -f ../compose.yml --profile e2e up -d --wait api-e2e web-e2e`), then runs Playwright. Healthchecks are added to `api-e2e` and `web-e2e` so `--wait` works.
- Ignore files: `.next-e2e` in `frontend/.gitignore`, `frontend/.dockerignore`, and `tsconfig.json`/`vitest.config.ts` exclusions.
- One-time wipe of the dev data: empty every collection in `cross_chat` (keeping indexes) and flush Redis database 0. Run by hand as a task, not part of the code.

## 5. Leftovers (criterion 6)

- Delete `.venv/` and `frontend/tsconfig.tsbuildinfo`. Add `tsconfig.tsbuildinfo` to `frontend/.gitignore`.
- Remove `app_env` from `app/config.py` and `APP_ENV` from `compose.yml`.
- Un-export names used only in their own file: `avatarColor`, `SocketHandlers`, `MessagePart`, `SearchConversation`. Each is checked first, and any that tests import stay exported.
- Retake `docs/specs/unread-notifications/screenshots/01-unread.png`.

## How tests prove the acceptance criteria

| Criterion | Proof |
| --- | --- |
| 1 | Vitest in `ChatProvider` tests (fake timers): an event for a change the lists already show causes no reload; an event the lists do not show causes exactly one; a burst causes one. A `ChatShell` test: creating a channel makes one list reload in total. A Playwright check counts list requests during a create, join, and leave. |
| 2 | Vitest in `Composer.test.tsx`: typing a 5-letter name quickly sends one request after the pause, never one per letter, and an older answer cannot replace a newer one. |
| 3 | A config test (`frontend/test/cleanup.test.ts`) asserts the `Dockerfile` command contains `--reload-dir app`. Manual check: touch a file in `tests/`, and the API log shows no reload. |
| 4 | The same config test asserts `api-e2e` uses `cross_e2e` and Redis database 1, that `web-e2e` points at `api-e2e`, and that the Playwright default `baseURL` is port 3001. Manual check: count documents in `cross_chat` before and after a full e2e run. They must match. |
| 5 | Manual check after the wipe: every `cross_chat` collection has 0 documents. |
| 6 | The same config test asserts `.venv` is absent, `tsconfig.tsbuildinfo` is git-ignored, and `app_env` appears nowhere in the code or Compose file. The existing backend, frontend, type check, and Playwright suites still pass. |

## Finish check

- **Validation / security:** unchanged. The e2e API uses the same origin checks, with its own allowed origin.
- **Error handling:** if `global-setup` cannot reach Docker, it fails with a clear message instead of running against the wrong data.
- **Database behavior:** the wipe uses `deleteMany` so indexes stay, as in the backend test cleanup. The e2e database gets its indexes at API startup.
- **Consistency:** names follow the existing Compose services and scripts.
