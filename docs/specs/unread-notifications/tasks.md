# Tasks: unread notifications

## Phase 1: backend (tests first)

- [x] Test (`tests/test_unread.py`): another user's message raises `unread_count` in `GET /channels` and `GET /dms`; own messages do not; non-joined channels show 0. Fail, then implement `last_read_seq`, `unread_counts`, and the list fields.
- [x] Test: `POST /conversations/{id}/read` sets the counter to 0, never moves backwards, accepts `seq`, clamps to latest, rejects negative `seq` (422), 403 for non-members of a channel, 404 for strangers' DMs and bad ids. Fail, then implement.
- [x] Test: join and new DM start at 0, leave then rejoin starts at 0, a row without `last_read_seq` counts as read, and the counter caps at 100. Fail, then implement.
- [x] Test: `read.updated` reaches the user's own socket and nobody else's. Fail, then implement `events.read_updated`.

## Phase 2: frontend (tests first)

- [x] Test: `Sidebar` shows a counter, `99+`, and the highlight; none when 0. Fail, then implement.
- [x] Test: `ChatProvider` seeds counts from the lists, increments on others' messages in other conversations, ignores own messages and edits, stays unread when the tab is hidden, clears on opening and on `read.updated`, and calls the read endpoint. Fail, then implement.
- [x] Test: toasts show author, place, and preview, open the conversation on click, auto-dismiss, cap at 3, and skip the open conversation and own messages. Fail, then implement `Toasts.tsx`.
- [x] Test: the tab title shows the total unread. Fail, then implement.

## Phase 3: end to end and converge

- [x] Playwright with two browsers: badge and toast appear, opening clears them, a reload keeps them cleared.
- [x] Run all suites (backend, frontend, type check, Playwright) and the finish check.
- [x] Converge: compare `spec.md` criteria to passing tests, tick this file, add to Completed goals in `.cursor/context.md`, and re-read it.
