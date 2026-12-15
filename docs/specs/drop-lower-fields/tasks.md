# Tasks: drop `_lower` fields

Spec: `spec.md`. Plan: `plan.md`. Do not start until the user confirms implementation.

## Phase 1: Usernames and emails stored lowercase

- [x] Write failing tests in `tests/test_auth.py`: `Alice` signs up as `alice` (signup, `me`, message author); email stored lowercase; duplicate email in another case returns 409; `ALICE` after `alice` returns 409; login as `Alice` works; five mixed-case failures return 429.
- [x] Run them and confirm they fail because the username keeps its case.
- [x] Add the lowercase validators in `app/schemas.py` and stop writing `username_lower` / `email_lower` in `app/routers/auth.py`.
- [x] Switch the unique indexes in `app/db.py` to `username` and `email`.
- [x] Re-run the auth tests.

## Phase 2: Channel names stored as typed

- [x] Write failing tests in `tests/test_channels.py`: name returned as typed from create, get, and list; document has no `name_lower`; `design team` after `Design Team` returns 409; `beta`, `Alpha`, `gamma` list as `Alpha`, `beta`, `gamma`.
- [x] Run them and confirm they fail for the right reason.
- [x] Remove `name_lower` in `app/routers/channels.py`, add the collation index in `app/db.py`, and sort the directory with `casefold` in `app/services/membership.py`.
- [x] Re-run the channel tests.

## Phase 3: Searches and lists use the stored values

- [x] Write failing tests: member search and user search return the same users for `AL` and `al`, sorted by username; the DM list stays ordered.
- [x] Run them and confirm they fail (or error) because the code still reads `username_lower`.
- [x] Update `app/routers/channels.py` (members), `app/routers/users.py`, and `app/routers/dms.py`.
- [x] Re-run the tests.

## Phase 4: No `_lower` left

- [x] Write the failing `tests/test_no_lower_fields.py`: no `_lower` key on any `users` or `conversations` document, no `_lower` in their indexes, and no `_lower` text in `app/` or `.cursor/rules/fastapi-pydantic.mdc`.
- [x] Update `.cursor/rules/fastapi-pydantic.mdc` and `docs/specs/chat-app/plan.md`.
- [x] One-time: drop `username_lower_1`, `email_lower_1`, and `name_lower_1` in `cross_chat`, `cross_test`, and `cross_e2e`; restart `api` and `api-e2e` so the new indexes are created.
- [x] Run the new test file and confirm it passes.

## Phase 5: Converge

- [x] Fix any existing test that signed up with a mixed-case username.
- [x] Run the backend suite, the Vitest suite, `tsc --noEmit` (then delete `frontend/tsconfig.tsbuildinfo`), and `npm run test:e2e` twice.
- [x] Run the finish check from `plan.md`.
- [x] Tick this file and update `.cursor/context.md`: move the goal to Completed goals, then re-read it.
