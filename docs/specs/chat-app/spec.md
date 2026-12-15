# Chat app

## Summary

A web chat application. A user signs up, logs in with a username and password, sees channels on the left and the messages of the selected channel on the right. Users can create channels, join and leave channels, post and edit messages, tag other users in channel messages, search messages in their channels, and chat one-to-one with other users. The UI must look professional.

## Behavior

### Signup, login, and session

- A visitor can create an account with a username, an email address, and a password.
- Usernames are unique. Uniqueness ignores letter case (`Nitin` and `nitin` are the same name). A taken username is rejected with a clear error.
- Email addresses are unique, also ignoring letter case. A malformed or already registered email is rejected with a clear error.
- The email address is stored with the account. It is not verified in this version, it is not used to log in, and it is never shown to other users.
- A username is 3 to 32 characters: letters, digits, and underscores.
- A password is 8 to 128 characters. A password that is too short or too long is rejected with a clear error.
- After a successful signup the user is logged in and lands on the chat screen.
- A user logs in with a username and password. After a successful login the user lands on the chat screen.
- A failed login shows one generic error and does not reveal whether the username or the password was wrong.
- A logged-in user can log out. After logout the session is ended and the chat screen is no longer reachable until the user logs in again.
- A visitor who is not logged in who opens the chat screen is sent to the login screen.
- A session expires after a period of inactivity, and the user is then sent to the login screen.

### Layout

- The left side shows the channel list and a control to create a channel. It also shows the user's direct messages.
- The right side shows the messages of the selected channel or direct message, and a box to write a new message.
- The left side has a logout control.

### Channels

- A user can create a channel by giving it a name of 1 to 80 characters.
- Channel names are unique, ignoring letter case. Creating a channel with a name that is already taken shows a clear error.
- The creator of a channel is automatically a member of it.
- Every channel has a visibility value. For now every channel is public. The value exists so private channels can be added later.
- Public means any logged-in user can see that the channel exists (its name appears in the list) and can join it. It does not mean non-members can read it.
- The channel list has two groups, in this order:
  1. Channels the user is a member of.
  2. Channels the user is not a member of.
- A user must be a member of a channel to view its messages or post in it.
- Selecting a channel the user is not a member of shows only the channel name and a clear "Join" action. No messages are shown.
- Joining a channel moves it from the second group to the first group and opens its messages.
- A member can leave a channel. Leaving moves the channel from the first group to the second group.
- After leaving, the user can no longer view or post in the channel until they join again. Messages the user already posted stay in the channel for the remaining members.
- A user can join again after leaving. After rejoining they see the full message history of the channel.
- The creator of a channel has no special rights. The creator can leave like any other member.
- A channel with no members still exists, remains public, and can be joined by anyone.
- Direct conversations cannot be left.

### Messages

- A member of a channel can post a message in it.
- Every message has a created date and an updated date.
- A new message has an updated date equal to its created date.
- Messages are ordered newest first by created date. On screen the newest message is at the bottom of the message pane, next to the box for writing a message, as in common messaging apps. Older messages are above it.
- When a conversation opens, the user sees the most recent messages, scrolled to the bottom.
- To see older messages the user scrolls up. Older messages are loaded in pages as the user reaches the top. While a page is loading, a loading indicator is shown. When there are no more older messages, the pane says so.
- A new message arriving while the user is reading older messages does not pull the view to the bottom. A "new messages" prompt lets the user jump to the bottom. If the user is already at the bottom, the view stays at the bottom.
- The author of a message can edit it. Editing changes the text and sets the updated date. The created date does not change. The message keeps its position, because position depends on the created date.
- An edited message is visibly marked as edited.
- Other users cannot edit a message they did not write.
- A message has at most 4000 characters. This limit is one configurable value, not hard-coded in several places. Empty messages, whitespace-only messages, and messages over the limit are rejected with a clear error, and the typed text is kept so the user can fix it.
- A user can tag another user in a channel message.
- Only members of that channel can be tagged. A tag of a username that does not exist or is not a member is rejected.
- Tags are visible to everyone who can read the message, and are highlighted in a different color from the rest of the message text.
- Editing a message can add or remove tags.
- Tags are never removed because someone leaves a channel. If a tagged user leaves, the tag in earlier messages stays in the message and stays highlighted.

### Direct messages

- A user can start a one-to-one conversation with any other user.
- A direct conversation between two users is the same conversation regardless of who started it.
- Direct messages have the same created date, updated date, ordering, paging, length limit, and edit behavior as channel messages.
- Only the two participants can see a direct conversation.
- Tagging is not available in direct messages for now. A direct message that contains a tag is rejected, and the tag option is not offered.

### Search

- A user can search messages by text.
- Search covers only channels the user is currently a member of and the user's own direct conversations.
- After the user leaves a channel, its messages no longer appear in that user's search results. After rejoining, they do again.
- Search results show the message text, author, date, and the channel or conversation it belongs to.
- Selecting a result opens that channel or conversation.
- An empty search shows nothing and does not error. A search with no matches shows an empty state.

### Live updates

- New messages, edits, and channel membership changes (joins and leaves) appear for other members who have the same channel open, without a page reload.

### UI quality

- The interface looks professional: consistent spacing, typography, and colour, clear selected and hover states, readable message timestamps, and empty, loading, and error states.
- The layout works on a typical laptop screen and degrades sensibly on a narrow screen.

## Acceptance criteria

1. A visitor can sign up with a valid new username, email, and password, and lands on the chat screen logged in.
2. Signup rejects a taken username (case-insensitive), an invalid username, a malformed or already registered email (case-insensitive), and a password outside 8 to 128 characters, each with a clear error.
3. A user with a valid username and password can log in and sees the chat screen.
4. A wrong username or password is rejected with the same generic error in both cases.
5. A logged-out visitor cannot load the chat screen or any chat data and is sent to login.
6. Logging out ends the session, and the previous session can no longer be used.
7. An idle session expires.
8. A user can create a channel, and is a member of it immediately.
9. Creating a channel with a duplicate name (case-insensitive) is rejected with a clear error.
10. A user can join a channel they are not in, and the channel moves to the joined group.
11. A member can leave a channel, and the channel moves to the not-joined group.
12. After leaving, the user cannot view or post in the channel, their earlier messages remain for others, and they can join again and see the full history.
13. The channel list shows joined channels first, then not-joined channels.
14. Every channel has a visibility value, and it is public.
15. A non-member sees a channel's name and a Join action, and cannot view its messages or post in it.
16. A member can post a message, and it has equal created and updated dates.
17. The newest message appears at the bottom of the pane, and the pane opens scrolled to the bottom.
18. Scrolling up loads older messages in pages, shows a loading indicator, and shows an end-of-history message when there are no more.
19. A new message arriving while the user reads older messages does not move the view and offers a jump to the bottom.
20. An author can edit their own message: the text and updated date change, the created date and position do not, and the message is marked edited.
21. A user cannot edit someone else's message.
22. Empty, whitespace-only, and over-4000-character messages are rejected, and the typed text is kept.
23. A channel message can tag a member of that channel, the tag is highlighted in a different color for everyone who sees it, and tagging a nonexistent user or a non-member is rejected.
    - A tag stays in the message and stays highlighted after the tagged user leaves the channel.
    - A user's email is never shown to other users.
24. Two users can chat one-to-one, both see the same conversation, and nobody else can see it.
25. Tags are not allowed in direct messages, and direct conversations cannot be left.
26. Search finds messages by text only in the user's joined channels and own direct conversations, and results open their channel or conversation.
27. Messages in a channel the user left are not in their search results.
28. A new or edited message, join, or leave appears for another member with the channel open, without reload.
29. The UI shows empty, loading, and error states and has a consistent professional look.

## Out of scope

- Private channels and channel access control beyond the visibility value (the value is stored only).
- Password reset, email verification, logging in with email, sending any email, and profile editing.
- File or image uploads, emoji reactions, threads.
- Group direct messages with more than two people.
- Notifications (email, push) for tags. Tags are only shown in the app.
- Deleting a channel, deleting messages.
- Admin or moderator roles.

## Open questions

- The limits (4000 message characters, 80 channel name characters, 3 to 32 username characters, 8 to 128 password characters) are chosen by the assistant as sensible defaults. Confirm or change them.
