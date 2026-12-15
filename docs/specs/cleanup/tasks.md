# Tasks: cleanup

Implementation starts only after you explicitly confirm. Each change starts with a failing test.

## Phase 1: one reload per action

- [x] Test (`ChatProvider`, fake timers): `membership.changed` and `dm.created` events for a change the lists already show cause no reload. Fail, then implement the delayed check.
- [x] Test: an event the lists do not show (a change from the user's other tab) causes exactly one reload, and a burst of events causes one. Fail, then implement.
- [x] Test (`ChatShell`): creating a channel and starting a DM each cause one reload of the lists. Fail, then confirm after the change.

## Phase 2: tag lookup

- [x] Test (`Composer`): typing a name quickly sends one lookup after a 200 ms pause, not one per letter, and a stale answer never replaces a newer one. Fail, then add the pause. Update existing Composer tests that expect instant suggestions.

## Phase 3: isolated end-to-end stack

- [x] Test (`frontend/test/cleanup.test.ts`): the `Dockerfile` command has `--reload-dir app`; `compose.yml` has `api-e2e` (`cross_e2e`, Redis database 1, port 8001) and `web-e2e` (points at `api-e2e`, port 3001, `NEXT_DIST_DIR`); the Playwright default `baseURL` is port 3001. Fail first.
- [x] Add `--reload-dir app` to the `Dockerfile`.
- [x] Add the `e2e` profile services to `compose.yml` with healthchecks, and `distDir` from `NEXT_DIST_DIR` in `next.config.ts`.
- [x] Add `e2e/global-setup.ts`, update `playwright.config.ts` and the `test:e2e` script, and add `.next-e2e` to the ignore files and exclusions.
- [x] Run the end-to-end suite against the new stack and confirm all tests pass.
- [x] Count documents in `cross_chat` before and after a full e2e run. They must match.

## Phase 4: leftovers and one-time wipe

- [x] Test (same file): `.venv` is absent, `tsconfig.tsbuildinfo` is git-ignored, and `app_env` appears nowhere in the code or `compose.yml`. Fail first.
- [x] Delete `.venv/` and `frontend/tsconfig.tsbuildinfo`, ignore the build info file, and remove `app_env` and `APP_ENV`.
- [x] Un-export `avatarColor`, `SocketHandlers`, `MessagePart`, and `SearchConversation` where nothing else imports them.
- [x] Wipe the dev data once: empty every collection in `cross_chat` and flush Redis database 0. Confirm every collection has 0 documents.
- [x] Retake `docs/specs/unread-notifications/screenshots/01-unread.png`.

## Phase 5: converge

- [x] Run backend, frontend, type check, and Playwright suites. Check the API log: a `tests/` edit does not reload it, and one create-channel makes one list reload.
- [x] Run the finish check from the plan.
- [x] Compare `spec.md` criteria to passing tests, tick this file, move Cleanup to Completed goals in `.cursor/context.md`, and re-read it.
