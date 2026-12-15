# Plan: store names as they are, no `_lower` copies

Spec: `spec.md` (approved). Backend only; the frontend needs no code change.

## Approach

- **Usernames and emails** are lowercased once, at the request boundary, by Pydantic validators. Everything after that (storage, lookups, sorting, prefix search, the login throttle key) uses the stored value directly, so no handler calls `.lower()` on a username or email again.
- **Channel names** are stored as typed. Case-insensitive uniqueness comes from a **unique index with a case-insensitive collation** (`en`, strength 2) on `name`, limited to `type = "channel"`. No second field is needed. Collation applies to the index, so `insert_one` needs no change and still raises `DuplicateKeyError`, which stays a 409.
- **Channel list order** is case-insensitive alphabetical, sorted in code with `str.casefold` on `name` (the list is already sorted in code and cached).

## Files

| File | Change |
| --- | --- |
| `app/schemas.py` | `SignupRequest`: after-validators lowercase `username` (after the pattern check) and `email`. `LoginRequest`: after-validator lowercases `username`. |
| `app/routers/auth.py` | Insert only `username` and `email`. Drop `username_lower` / `email_lower`. Duplicate detection checks `keyPattern` for `email`. Login looks up `{"username": body.username}`. `_failure_key` uses the username as given (already lowercased by the schema). |
| `app/routers/channels.py` | Remove `name_lower`. Member search: prefix regex on `username` (query lowercased), sort by `username`, projection `{"username": 1}`. |
| `app/routers/users.py` | Prefix regex on `username`, sort by `username`, projection `{"username": 1}`. |
| `app/routers/dms.py` | Sort DMs by `other["username"]`. Projection `{"username": 1}`. |
| `app/services/membership.py` | `channel_directory`: projection without `name_lower`, sort with `key=lambda doc: doc["name"].casefold()`. |
| `app/db.py` | Unique indexes on `username` and `email`. Unique partial index on `name` with `collation={"locale": "en", "strength": 2}`, `partialFilterExpression={"type": "channel"}`, named `channel_name_unique`. |
| `.cursor/rules/fastapi-pydantic.mdc` | Replace the "store lowercase copies" line: usernames and emails are lowercased by a validator before saving; other names are stored as typed; case-insensitive uniqueness uses a collation index. |
| `docs/specs/chat-app/plan.md` | Update the data model lines (users fields, channel fields, indexes, `loginfail` key) to match. |
| `.cursor/context.md` | Move to Completed goals after convergence. |

Search (`app/routers/search.py`) and messages do not use `_lower`, so they are unchanged. Mentions are stored as user ids, so they are unaffected.

## Existing databases

The dev database is empty, but `cross_chat`, `cross_e2e`, and `cross_test` still carry the old unique indexes `username_lower_1`, `email_lower_1`, and `name_lower_1`. Documents without those fields would all collide on `null`. A one-time step drops those three indexes in each database (`mongosh`, `dropIndex`). No code is added for this, and `ensure_indexes` stays plain. The new indexes are created on the next API start. The `api-e2e` stack calls `ensure_indexes` on start as well.

## How tests prove each criterion

Backend tests (pytest, `cross_test`):

| Criterion | Test |
| --- | --- |
| 1. Username lowercase everywhere | `tests/test_auth.py`: sign up as `Alice`; signup response, `GET /auth/me`, and a posted message's author all show `alice`. |
| 2. Email lowercase and duplicate | `tests/test_auth.py`: `Alice@Example.com` stored as `alice@example.com` (read from Mongo); signing up again with `alice@example.COM` returns 409 "Email is already registered". |
| 3. Login ignores case, throttle shared | `tests/test_auth.py`: signup `alice`, login as `Alice` succeeds; five wrong attempts alternating `Alice` / `alice` then return 429. Signup `ALICE` after `alice` returns 409 "Username is already taken". |
| 4. Channel as typed | `tests/test_channels.py`: `Design Team` is returned as `Design Team` from create, get, and list, and the stored document has no `name_lower`. |
| 4a. Duplicate and order | `tests/test_channels.py`: `design team` after `Design Team` returns 409. Channels `beta`, `Alpha`, `gamma` list as `Alpha`, `beta`, `gamma`. |
| 5. No `_lower` anywhere | New `tests/test_no_lower_fields.py`: after signing up and creating a channel, no document in `users` or `conversations` has a key ending in `_lower`, and no index in either collection mentions one. A second test scans `app/` and `.cursor/rules/fastapi-pydantic.mdc` for `_lower` and finds none. |
| 6. Case-insensitive suggestions | `tests/test_channels.py` and `tests/test_dm.py`: member and user search return the same users for `AL` and `al`, ordered by username. DM list stays ordered. |
| 7. Rule and plan updated | The scan test above covers the rule file. `docs/specs/chat-app/plan.md` is checked in the converge step. |
| 8. Everything passes | Full backend, frontend, type check, and end-to-end runs. |

Existing tests that signed up with mixed-case usernames, if any, are updated to expect lowercase.

## Finish check

- **Validation:** lowercase happens after the pattern and length checks, so error messages and limits are unchanged.
- **Security:** no new input paths. Prefix regexes keep `re.escape`. Login keeps the same generic error and timing path (`verify_dummy`).
- **Error handling:** duplicates remain 409 with the same messages; the email-versus-username choice reads `keyPattern` for `email`.
- **Database behavior:** unique indexes and the collation index are checked by the duplicate tests. Index names are verified by the no-`_lower` test.
- **Consistency:** validators follow the existing `field_validator` style in `schemas.py`.
