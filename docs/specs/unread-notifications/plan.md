# Plan: unread notifications

The full outline was reviewed and accepted as the chat in the planning step. This file records the final shape.

## Data model

- `memberships` rows gain `last_read_seq` (int). Unread count = messages in the conversation with `seq > last_read_seq` and `author_id != me`, capped at 100 (`count_documents(..., limit=100)`), served by the existing `(conversation_id, seq desc)` index.
- A row without `last_read_seq` counts as fully read (no flood after upgrading).
- `join` sets `last_read_seq` to the conversation's current `last_seq` when the row is new (`$setOnInsert`), so an existing member who "joins" again keeps their position. Leaving deletes the row, so rejoining starts again at the current `last_seq`.

## API

- `GET /api/channels` and `GET /api/dms` return `unread_count` on joined channels and on DMs (`0` for channels the user has not joined).
- `POST /api/conversations/{id}/read` with optional body `{ "seq": int }`: member only (same 403 and 404 rules as `get_accessible_conversation`). Moves `last_read_seq` forward only (`$max`) to `seq`, or to the conversation's latest when omitted. `seq` is clamped to the conversation's `last_seq` and rejected below 0 (422). Returns `204`.
- New live event on `user:{id}`: `{ "type": "read.updated", "conversation_id": ... }`, so the user's other tabs clear the counter. Publish failures are logged and never fail the request.

## Backend files

- `app/services/membership.py`: `join` sets `last_read_seq`; `mark_read`; `unread_counts`.
- `app/schemas.py`: `unread_count` on `ChannelOut` and `DmOut`; `ReadRequest`.
- `app/routers/channels.py`, `app/routers/dms.py`: fill `unread_count`.
- `app/routers/messages.py` or a new `app/routers/read.py`: the read endpoint (a new router file, registered in `app/main.py`, with `verify_origin` like the others).
- `app/services/events.py`: `read_updated`.

## Frontend files

- `frontend/lib/types.ts`: `unread_count`, `read.updated`.
- `frontend/components/ChatProvider.tsx`: `unread` map, `activeConversationId`, `setActiveConversation`, `markRead`, toast queue; increments on `message.created` from others unless the conversation is active and the tab is visible; clears on `read.updated`; refetches on reconnect (already does).
- `frontend/components/Sidebar.tsx`: highlight and badge.
- `frontend/components/Toasts.tsx` (new), mounted in `ChatShell.tsx`.
- `frontend/components/ConversationView.tsx`: tells the provider which conversation is open; `visibilitychange` handling lives in the provider.
- Tab title: set in the provider from the total.

## How tests prove the acceptance criteria

- `tests/test_unread.py` (criteria 1, 2, 4, 5, 9, 10, and the `read.updated` part of 3).
- Vitest: `ChatProvider` unread logic and tab title (1, 2, 3, 6, 8), `Sidebar` badge and `99+` (1, 5), `Toasts` and the provider toast rules (7).
- Playwright with two browsers (1, 3, 4, 7).

## Finish check

Validation (ids and `seq` bounds), security (membership required, own events only), error handling (a failed read call is quiet and retried on the next event, it never blocks reading), database behavior (`$max` update, new field on existing rows), consistency with surrounding names.
