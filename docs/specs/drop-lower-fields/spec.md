# Store names as they are: no `_lower` copies

## Request

The user does not want `username_lower`, `email_lower`, or `name_lower` stored next to the real values.

- Usernames and emails are stored in lowercase only. Users should understand that these two values are always lowercase.
- Channel names are stored exactly as typed.
- Remove the `_lower` pattern from the stored data everywhere.

## Today

- A user has `username` and `username_lower`, and `email` and `email_lower`. The first of each keeps the case the person typed, so "Alice" is shown as "Alice" while "alice" is blocked as a duplicate.
- A channel has `name` and `name_lower`. The lowercase copy decides whether a name is taken, and orders the channel lists.
- The project rule for the backend tells future work to add lowercase copies.

## Behavior after the change

1. **Usernames are lowercase.** Signing up as "Alice" creates the account `alice`. Everywhere the name appears (header, sidebar, messages, tags, direct messages, search results, tag suggestions) it is shown as `alice`. Letters typed in any case are accepted at signup, and the saved name is lowercase.
2. **Emails are lowercase.** An email typed as "Alice@Example.com" is saved as `alice@example.com`. Two emails that differ only by case are the same email, and the second signup is rejected with the same duplicate message as today. The email is still never shown to other users.
3. **Login ignores case.** Typing "Alice" or "alice" as the username logs into the same account. A wrong password still gives the same generic error. The failed-login limit counts both spellings together.
4. **Duplicates.** Signing up with a username that exists in any letter case is rejected with the same message as today.
5. **Channels keep their typed name.** A channel created as "Design Team" is stored, shown, and returned as "Design Team". Creating "design team" afterwards is rejected as a duplicate, and the channel lists stay alphabetical ignoring case.
6. **No `_lower` fields.** No stored user or channel has `username_lower`, `email_lower`, or `name_lower`. Uniqueness for usernames and emails comes from the stored lowercase value itself.
7. **Everything that used the copies still works.** Tag suggestions and user search by prefix (typed in any case), the DM partner list, member lists, and the channel lists keep their current order and results.
8. **The project rules and docs match.** The backend rule file no longer tells future work to add lowercase copies. It describes the new convention: usernames and emails are lowercased before saving, and other names are saved as typed.
9. **Development data.** The development database is empty now, so there is nothing to migrate. Old indexes on the removed fields must not be left behind, or they would reject new signups.

## Acceptance criteria

1. After signing up with "Alice", the account's username is `alice` in the signup response, the current-user response, and on every message and member list.
2. After signing up with "Alice@Example.com", the stored email is `alice@example.com`. Signing up again with "alice@example.COM" fails with 409.
3. Signing up as "ALICE" after "alice" exists fails with 409. Logging in as "Alice" with the right password succeeds. Five wrong attempts mixing "Alice" and "alice" trigger the limit.
4. A channel created as "Design Team" comes back as "Design Team" from every endpoint, and its document has no `name_lower`.
4a. Creating "design team" after "Design Team" exists fails with 409. A channel list containing "beta", "Alpha", and "gamma" is returned as Alpha, beta, gamma.
5. No document in `users` or `conversations` has a field ending in `_lower`, and no index on those collections refers to one.
6. Typing "@AL" and "@al" gives the same suggestions. DM partners and channel lists keep working.
7. The backend rule file and the chat-app plan no longer mention `_lower` copies as the way to do it.
8. All backend, frontend, type-check, and end-to-end tests pass.

## Decisions from review

- **Channel name duplicates:** "Design" and "design" are still the same name. The second is rejected with the same message as today, even though no lowercase copy is stored. Source: user.
- **Channel list order:** alphabetical ignoring case, as today. Source: user.

## Out of scope

- Changing the username letter, digit, and underscore rule, or the length limits.
- Renaming or editing usernames, emails, or channels after they are created.
- Showing a different display name than the saved username.
- Migrating old data (the development database is empty).
- Message text and tags: messages are stored exactly as typed.
