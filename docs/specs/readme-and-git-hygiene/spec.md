# README with system design, and keep junk out of git

## Request

Before the first push:

1. Make sure files that should not be in the repository are not tracked.
2. Add a `README.md` that includes the system design of Cross Chat.

## Today

- There are no commits yet. Everything listed by `git status` is still untracked.
- Root `.gitignore` covers `.venv`, Python caches, `frontend/node_modules`, and `frontend/.next`. It does not cover `.env`, `.DS_Store`, Playwright output, or `frontend/.next-e2e`.
- `frontend/.gitignore` already ignores `node_modules`, `.next`, `.next-e2e`, `next-env.d.ts`, `tsconfig.tsbuildinfo`, and Playwright report folders.
- There is no `README.md`.

## Behavior after the change

1. **Junk stays out of git.** The ignore rules cover local secrets, OS junk, caches, and generated frontend output so a normal `git add` does not pick them up. Files that already exist and match those rules are not added.
2. **Source of truth stays in.** Application code, tests, Compose and Docker files, `docs/specs/`, and `.cursor/rules/` plus `.cursor/context.md` are intended to be committed. Spec screenshots under `docs/specs/` stay in the repo.
3. **README exists at the repo root.** It names the product (Cross Chat), says what it is in a few sentences, and shows how to run the development stack.
4. **System design in the README.** The README includes a system-design section with:
   - The main pieces and how they talk to each other (browser → Next.js → FastAPI; FastAPI ↔ MongoDB; FastAPI ↔ Redis for sessions, cache, and pub/sub; WebSocket live events).
   - A simple architecture diagram (Mermaid is fine).
   - A short data-model sketch: `users`, `conversations`, `memberships`, `messages`, and the role of Redis.
   - How a live message reaches other clients (write to Mongo, publish on Redis, WebSocket fan-out).
5. **Not a second plan.** The README does not copy every route, Redis key, and index from `docs/specs/chat-app/plan.md`. It points readers to `docs/specs/` for detail.

## Acceptance criteria

1. Root `.gitignore` ignores at least: `.env` and `.env.*`, `.DS_Store`, Python and pytest caches (already covered or restated), Playwright `test-results` and `playwright-report` wherever they appear, and `frontend/.next-e2e`.
2. `git status --ignored` (or an equivalent check) shows those patterns as ignored. No secret or generated file listed under "Behavior after the change" is staged when adding the project for the first commit.
3. A root `README.md` exists. It introduces Cross Chat, explains how to start the stack, and has a system-design section with an architecture diagram and the data-model and live-message sketches above.
4. The README does not invent behavior that is not already true of the running app.

## Decisions from review

- **`.cursor/`:** commit `.cursor/rules/` and `.cursor/context.md`. Source: user.
- **Screenshots:** keep the PNG files under `docs/specs/*/screenshots/`. Source: user.

## Out of scope

- Creating the first git commit or pushing to a remote (wait for an explicit ask).
- Changing application behavior, APIs, or the Docker stack.
- Writing a full API reference or copying the entire chat-app plan into the README.
- Migrating or wiping development data.
