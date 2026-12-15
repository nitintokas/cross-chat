# Rename the product to Cross Chat

## Request

Change the product name from "Blink Chat" to "Cross Chat". Every place that says "blink" must change, including internal names (confirmed by the user).

## Behavior

- Every place a person sees the product name shows "Cross Chat": the browser tab titles (including the login and signup titles), the login and signup pages, the chat sidebar header, the mobile top bar, and the API's interactive documentation title.
- Every internal name that says "blink" for this product is renamed to the "cross" equivalent:
  - The development database name `blink_chat` becomes `cross_chat`.
  - The test database name `blink_test` becomes `cross_test`.
  - The Docker Compose project name `blink-ai-design` becomes `cross-chat`.
  - The web package name `blink-chat-web` becomes `cross-chat-web`.
- Project documents that name the old database or test database (plan and tasks of the chat app) are updated to the new names, so the written docs match the code.
- Features, layout, colors, and logic stay as they are.

## Acceptance criteria

1. No screen of the web app shows the text "Blink Chat". The same name appears as "Cross Chat" wherever it appeared before.
2. The browser tab titles read "Cross Chat", "Log in | Cross Chat", and "Sign up | Cross Chat".
3. The API title reads "Cross Chat".
4. No source, configuration, or project document file contains "blink" (in any letter case), except the history entries in `.cursor/context.md` and the names of other projects mentioned there.
5. The app works after the rename: the backend, frontend, and end-to-end tests all pass against the renamed databases and Compose project.
6. Existing tests that check the product name or database names are updated and pass.

## Consequence to know about

Renaming the development database and the Compose project means the stack starts with an empty database and new Docker volumes. Existing development accounts, channels, and messages in `blink_chat` are not carried over. They stay in the old database and volumes until deleted. No production data exists.

## Out of scope

- Renaming the workspace folder `blink-ai-design` on disk. Renaming it would change the path the editor and tools use. Rename it yourself if you want it renamed, and I will not touch it.
- The logo icon, colors, and any other branding.
- Other projects' names that appear as history in `.cursor/context.md` (for example, `blink-health-practice-1`). Past log entries are history and are not edited. A new Decision entry records this rename.

## Decided

- Development data is not migrated. The renamed stack starts empty and the data is rebuilt (user: "we can rebuild now"). The old `blink_chat` database and old Docker volumes are removed as part of the rename.

## Open questions

- Should the workspace folder `blink-ai-design` be renamed? Default assumption: no, you do that yourself.
