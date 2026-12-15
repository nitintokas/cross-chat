# Cleanup: fewer requests, quieter dev logs, no leftovers

## Request

The user saw a lot of logs and requests. Find what is unnecessary and clean it up, including anything the project created that it does not need.

## Findings behind this request

- An idle session makes no requests, so there is no polling to remove.
- Creating a channel, starting a direct message, joining, and leaving each reload the channel and DM lists twice: once from the action itself and once from the live event the server sends.
- Typing a tag (`@name`) in the message box sends one lookup request per keystroke.
- The API restarts, and drops every live connection, whenever a test file changes.
- End-to-end tests write to the development database, so the sidebar fills with test channels and the log fills with test traffic.
- Leftover files: a local `.venv` folder that nothing uses, a generated TypeScript build cache that is not ignored, an unused `app_env` setting, a few names that are exported but only used in their own file, and a screenshot that shows the old toast position.

## Behavior after the cleanup

1. **One reload per action.** Creating a channel, starting a direct message, joining a channel, and leaving a channel each reload the channel list and the DM list once, not twice. Every screen still ends up showing the right lists, for the user who acted and for other users who are affected.
2. **Calmer tag lookup.** While the user types a tag, the app waits for a short pause before asking for suggestions. Typing a whole name quickly sends one lookup, not one per letter. Suggestions still appear promptly, and an old answer never replaces a newer one.
3. **Stable dev API.** In development, the API restarts only when application code changes. Editing or adding tests does not restart it or drop connections.
4. **Isolated end-to-end tests.** Running the end-to-end tests never reads or writes the development database. They use their own database, which starts empty at the beginning of each run. Normal use of the app keeps using the development database.
5. **Clean development data.** The existing test channels and accounts in the development database are removed once, so the development stack starts empty.
6. **No leftovers.**
   - The unused `.venv` folder is deleted.
   - The TypeScript build cache file is deleted and ignored by git.
   - The unused `app_env` setting is removed from the configuration and from the Compose file.
   - Names that are exported but only used in their own file are no longer exported.
   - The unread-notifications screenshot is retaken so it shows the current toast position.

## Acceptance criteria

1. After creating a channel, a user's channel list and DM list are each requested once. The same holds for starting a DM, joining, and leaving. A second user who is affected still sees the change live.
2. Typing a 5-letter tag name in one quick burst sends one suggestion lookup. Stopping for a moment shows suggestions for the full text typed, and never for an older, shorter text.
3. Changing a file under `tests/` does not restart the API container's server. Changing a file under `app/` still does.
4. The end-to-end suite passes against its own database, and the development database has no new rows after a run.
5. The development database contains no test accounts or channels after the one-time wipe.
6. The leftover items listed above are gone, and all tests (backend, frontend, type check, end-to-end) still pass.

## Out of scope

- Turning off link prefetch in production (cannot be measured in the dev setup). Logged under Future goals.
- Batching the unread-count and DM-partner lookups. Not a problem at the current size. Logged under Future goals.
- Changing the access log format or log levels of the API.
- Anything that changes how the app looks or what users can do.

## Note on the one-time wipe

Wiping the development database also removes any accounts you made by hand while trying the app. They can be recreated through the signup page.

## Open questions

None.
