# Tasks: README and git hygiene

Spec: `spec.md`. Plan: `plan.md`. Do not start until the user confirms implementation.

## Phase 1: Ignore junk

- [x] Update root `.gitignore` with `.env`, `.env.*`, `.DS_Store`, `**/test-results/`, `**/playwright-report/`, `frontend/.next-e2e` (and keep existing entries).
- [x] Confirm with `git check-ignore -v` that those paths are ignored.

## Phase 2: README with system design

- [x] Add root `README.md` with intro, stack, how to run, system-design section (Mermaid diagram, data-model sketch, live-message path), and a pointer to `docs/specs/`.
- [x] Re-read against the running stack and the chat-app plan so nothing is invented.

## Phase 3: Converge

- [x] Confirm screenshots and `.cursor/rules` + `.cursor/context.md` are still intended for the first add (not ignored).
- [x] Tick this file and update `.cursor/context.md` (Completed goals; remove the Future goals entry).
