# Unread notifications and message counters

## Request

When someone else sends a message, the user is notified. The channel or direct conversation that received the message is highlighted and shows a counter of new messages. When the user opens that conversation, the highlight and counter go away.

## Decided with the user

- Notifications are in the app only: a sidebar highlight with a counter, plus a small toast inside the app. No browser desktop notifications.
- Unread state is stored on the server, so it survives a reload, logout and login, and works on another browser.

## Behavior

- When another user posts in a channel the user has joined, or in one of the user's direct conversations, that sidebar row is highlighted and shows a counter of unread messages (`1`, `2`, ... and `99+` when there are 100 or more).
- Opening the conversation clears its highlight and counter. The same happens in the user's other open tabs and browsers.
- The user's own messages never count as unread.
- If the user is viewing a conversation but the browser tab is hidden, new messages still count as unread until the user returns to the tab.
- A toast appears for a new message in a conversation the user is not currently viewing. It shows who wrote it, where, and a short preview of the text. Clicking it opens the conversation. It disappears by itself after a few seconds. At most 3 toasts show at once.
- The browser tab title shows the total unread count, for example `(4) Cross Chat`. With no unread messages it reads `Cross Chat`.
- Joining a channel or starting a direct conversation starts with zero unread (earlier history is not counted). Leaving a channel drops its unread state, and joining again starts at zero.
- People who have not joined a channel see no counter for it.
- Edited messages do not create new unread counts.

## Acceptance criteria

1. A message from another user in a joined channel or a DM raises that conversation's counter by one, live, without a reload.
2. The user's own messages do not change any counter.
3. Opening a conversation sets its counter to zero and removes the highlight, live in the user's other tabs too.
4. After a reload or a new login, counters match what is unread on the server. Opened conversations stay cleared.
5. A counter of 100 or more shows `99+`.
6. A hidden tab keeps messages unread in the conversation that is open. Returning to the tab clears them.
7. A toast shows for a message in a conversation that is not open, opens that conversation when clicked, goes away on its own, and never shows more than 3 at once. No toast shows for the open conversation or for the user's own messages.
8. The tab title shows the total unread count.
9. Joining a channel or starting a DM starts at zero. Leaving and rejoining starts at zero.
10. Only members can mark a conversation read. Non-members get the same errors as for reading messages. A user cannot read or change another user's unread state.

## Out of scope

- Browser desktop notifications, sounds, and mute settings.
- A different highlight when the user is tagged in a message.
- Marking a conversation as unread by hand.
- Unread counts for channels the user has not joined.

## Open questions

None.
