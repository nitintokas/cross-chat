# Tasks: rename to Cross Chat

Implementation starts only after you explicitly confirm. Each behavior starts with a failing test.

## Phase 1: failing tests

- [x] Test: `app.title` and `/openapi.json` title are "Cross Chat". Run it and confirm it fails because the title is "Blink Chat".
- [x] Test: default `Settings().mongo_db` is `cross_chat`, and the test database is `cross_test`. Run it and confirm it fails.
- [x] Test: Vitest checks that `Sidebar`, the mobile bar in `ChatShell`, and the login and signup forms show "Cross Chat" and not "Blink Chat", and that the layout, login, and signup `metadata` titles are the new ones. Run it and confirm it fails.
- [x] Test: a repository check fails if any tracked source, config, or doc file contains "blink" (case-insensitive), excluding `.git`, `node_modules`, `frontend/.next`, `.cursor/context.md`, and `docs/specs/rename-cross-chat/`. Run it and confirm it fails for the current files.

## Phase 2: rename

- [x] `app/main.py` and `app/config.py`: new API title and default database name.
- [x] `tests/conftest.py`: test database `cross_test`.
- [x] `compose.yml`: project name `cross-chat` and `MONGO_DB: cross_chat`.
- [x] Frontend: layout, login, and signup titles; brand text in `Sidebar.tsx`, `ChatShell.tsx`, and `AuthForms.tsx`; package name in `package.json` (and the lockfile if it holds the name).
- [x] Docs: update `docs/specs/chat-app/plan.md` and `tasks.md` to the new database names.

## Phase 3: environment

- [x] Stop the old stack and remove its containers and volumes (`docker compose -p blink-ai-design down -v`).
- [x] Start the new stack with `docker compose up -d --build` and confirm the API, web, Mongo, and Redis are healthy under the `cross-chat` project.

## Phase 4: verify and converge

- [x] Re-run all new tests and confirm they pass.
- [x] Run the full backend, frontend, and Playwright end-to-end suites. Update any e2e check that used the old brand text.
- [x] Take a screenshot of the login page and the chat sidebar to confirm "Cross Chat" is shown. Refresh the screenshots in `docs/specs/chat-app/screenshots/`.
- [x] Run the finish check from the plan (validation, security, error handling, database behavior, consistency).
- [x] Converge: compare `spec.md` acceptance criteria to the passing tests, tick this file, add the rename to Completed goals in `.cursor/context.md`, and re-read the log.
