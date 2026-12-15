# Plan: rename to Cross Chat

No data model, API, or behavior changes. Only names change.

## Files

| Area | File | Change |
| --- | --- | --- |
| Backend | `app/main.py` | `FastAPI(title="Cross Chat")` |
| Backend | `app/config.py` | default `mongo_db` becomes `cross_chat` |
| Backend tests | `tests/conftest.py` | `MONGO_DB` becomes `cross_test` |
| Compose | `compose.yml` | project `name: cross-chat`; `MONGO_DB: cross_chat` |
| Frontend | `frontend/app/layout.tsx` | title `Cross Chat` |
| Frontend | `frontend/app/(auth)/login/page.tsx`, `signup/page.tsx` | titles `Log in \| Cross Chat`, `Sign up \| Cross Chat` |
| Frontend | `frontend/components/Sidebar.tsx`, `ChatShell.tsx`, `AuthForms.tsx` | visible brand text `Cross Chat` (4 occurrences in total across the three files) |
| Frontend | `frontend/package.json` | name `cross-chat-web` (and the lockfile name field, if it holds the package name) |
| Docs | `docs/specs/chat-app/plan.md`, `tasks.md` | `blink_chat` and `blink_test` become `cross_chat` and `cross_test` |
| Log | `.cursor/context.md` | Completed goal added; Decision already logged |

`frontend/.next` is build output and is regenerated, not edited.

## Environment steps

- Stop the stack and remove the old project's containers and volumes (`docker compose -p blink-ai-design down -v`), so no stale `blink` data or volumes remain.
- Start the renamed stack with `docker compose up -d --build` under the new project name `cross-chat`. The database starts empty and the API creates its indexes on startup.
- The old `blink_chat` and `blink_test` databases live inside the removed Mongo volume, so they go away with it. The local Redis test db 15 is flushed per test and needs no change.

## How tests prove the acceptance criteria

The rename needs failing tests first, so each criterion gets a check that fails now:

1. **Visible name (criteria 1 and 2):** frontend Vitest tests render `Sidebar`, `ChatShell` (mobile bar), and the login and signup forms, and assert the text "Cross Chat" is present and "Blink Chat" is absent. A metadata test imports the three page and layout `metadata` objects and asserts the titles.
2. **API title (criterion 3):** a backend test asserts `app.title == "Cross Chat"` and that `/openapi.json` reports `info.title == "Cross Chat"`.
3. **Database names (criterion 5 and 6):** a backend test asserts the default `Settings().mongo_db` is `cross_chat` (with `MONGO_DB` unset for that test), and that the test run uses `cross_test`.
4. **No leftover "blink" (criterion 4):** a repository check test (Python) scans the tracked source, config, and doc files, excluding `.git`, `node_modules`, `frontend/.next`, `.cursor/context.md`, and `docs/specs/rename-cross-chat/`, for the case-insensitive text "blink" and fails if any is found. This test fails today and passes at the end.
5. **Works after the rename (criterion 5):** the full backend, frontend, and Playwright end-to-end suites pass against the new stack. Existing e2e checks that rely on the brand text, if any, are updated.

## Finish check (before calling it done)

- **Validation / security / error handling:** unchanged, because no logic changes. Confirm no config or cookie name depended on the old name (cookie is `sid`, unaffected).
- **Database behavior:** the app connects to `cross_chat`, creates indexes on startup, and a fresh signup works.
- **Consistency:** names match across code, Compose, tests, and docs.
