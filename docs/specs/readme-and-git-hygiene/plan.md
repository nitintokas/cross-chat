# Plan: README system design and git hygiene

Spec: `spec.md` (approved, including decisions to keep `.cursor/rules`, `.cursor/context.md`, and screenshots).

## Files

| File | Change |
| --- | --- |
| `.gitignore` | Add `.env`, `.env.*`, `.DS_Store`, `**/test-results/`, `**/playwright-report/`, `frontend/.next-e2e`. Keep existing Python and frontend ignores. |
| `README.md` | New. Product intro, how to run, system design (diagram, data model, live message path), pointer to `docs/specs/`. |
| `.cursor/context.md` | Move the goal to Completed goals after converge. |

No application code. No frontend or backend tests required for behavior; a small check can confirm the ignore patterns and that `README.md` exists with the expected section headings.

## README outline

1. **Title and one-paragraph pitch** — Cross Chat: channels, DMs, live updates.
2. **Stack** — Next.js, FastAPI, MongoDB, Redis (one short table or bullet list).
3. **Run locally** — `docker compose up` (ports 3000 / 8000). Mention e2e profile only in one line if useful.
4. **System design**
   - Mermaid diagram: Browser ↔ Next.js ↔ FastAPI; FastAPI ↔ MongoDB; FastAPI ↔ Redis (sessions, cache, pub/sub); WebSocket path.
   - Data model: `users`, `conversations`, `memberships`, `messages`, Redis roles (session, cache, pub/sub channels).
   - Live message path: post → Mongo (seq) → Redis publish → subscribers' WebSockets.
5. **Docs** — link to `docs/specs/` for specs and plans.

Content must match the running app (no invented services). Details stay in the chat-app plan.

## How tests prove acceptance

No product behavior change. Manual / light checks:

| Criterion | Check |
| --- | --- |
| 1–2. Ignore rules | After editing `.gitignore`, `git check-ignore -v` on sample paths (`.env`, `.DS_Store`, `frontend/test-results/x`, `frontend/.next-e2e/x`) reports a match. |
| 3–4. README | File exists; contains a system-design heading, a Mermaid fence, and mentions of MongoDB, Redis, and WebSockets. |

Optional: a Vitest or shell assertion in `frontend/test/` is not required; a one-off check during converge is enough.

## Finish check

- **Consistency:** README names match Cross Chat and Compose project `cross-chat`.
- **Honesty:** no routes or features that are not in the app.
- Validation / security / database: not applicable (docs and ignore only).
