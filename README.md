# Twiggy Genie

Order food by chatting. Twiggy Genie is a food delivery backend, an MCP server that any AI assistant can use, and a web chat agent built on the same tools.

> **Status:** Phase 2 of 8. Search, menus, carts, orders and the delivery simulator work over REST. The MCP server and the chat come next. Sections marked "Phase N" are filled in when that phase is done.

## Live links

| What         | Link    |
| ------------ | ------- |
| Web app      | Phase 7 |
| API          | Phase 7 |
| MCP endpoint | Phase 7 |

## Screenshot

Phase 4.

## Features

| Id    | Feature                                                                            |
| ----- | ---------------------------------------------------------------------------------- |
| M1    | Sign up, log in, and a profile with address, diet, allergens and budget            |
| M2    | Restaurant search, menus, carts, and orders that move through a simulated delivery |
| M3    | MCP server with 8 typed tools and a token per user                                 |
| M4    | Genie, a chat agent that asks when unsure and confirms before ordering             |
| M5    | Safety rules enforced in code                                                      |
| M6    | Eval script for the sample requests                                                |
| G1    | Streaming replies with visible tool calls                                          |
| G2    | Suggestions from past orders                                                       |
| G3    | Live order tracking in the chat                                                    |
| Bonus | Hinglish                                                                           |

## Architecture

The REST API and the MCP server share one service layer, which holds all the safety rules. Genie uses the same MCP server as any outside assistant. See [ARCHITECTURE.md](ARCHITECTURE.md) for diagrams, the data model and trade-offs.

## Tech stack

| Part    | In use now                                                                   | Planned                         |
| ------- | ---------------------------------------------------------------------------- | ------------------------------- |
| API     | TypeScript, Express, Zod, Drizzle, Postgres (Neon)                           | MCP TypeScript SDK              |
| Web     | Next.js 14, React                                                            | Tailwind, Vercel AI SDK, Gemini |
| Tooling | pnpm workspaces, Vitest, Supertest, PGlite, ESLint, Prettier, GitHub Actions |                                 |

## Quick start

You need Node 20.12 or newer, pnpm 10 (`npm install -g pnpm@10`) and a Postgres database. A free one from [Neon](https://neon.tech) works.

After cloning, run this in the project folder:

```bash
pnpm install
cp .env.example .env
```

Put your connection string after `DATABASE_URL=` in `.env`. Then create the tables, load the data and start both apps:

```bash
pnpm seed
pnpm dev
```

The web app is at http://localhost:3000 and the API is at http://localhost:4000. `pnpm seed` is safe to run again at any time.

## Get a test token

This creates a new user with the given profile and returns a token that lasts 24 hours. The commands are for Git Bash, macOS or Linux.

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

The response is `{"token":"..."}`. Send it as `Authorization: Bearer <token>`.

| Field       | Values                                                                                                                                                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `diet`      | `veg`, `eggetarian`, `jain`, `nonveg`                                                                                                                                                                                                                         |
| `allergens` | Any text. `dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg` and `shellfish` are checked against every dish, and common words such as `nuts`, `prawn` or `milk` are understood. Anything else is kept, and responses warn that our data does not track it. |
| `city`      | `Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`                                                                                                                                                                                                |
| `budget`    | Rupees, optional                                                                                                                                                                                                                                              |

## Connect an MCP client

Phase 3, with steps for MCP Inspector and Claude Desktop.

## MCP tools

These names are fixed by the brief. The exact inputs and outputs are added in Phase 3.

| Tool                 | Input                  | Output                                            |
| -------------------- | ---------------------- | ------------------------------------------------- |
| `search_restaurants` | Filters                | Restaurants with ETA and open status              |
| `get_menu`           | Restaurant id, filters | Dishes, each marked safe or blocked for this user |
| `add_to_cart`        | Dish id, quantity      | Updated cart                                      |
| `view_cart`          | None                   | Current cart                                      |
| `preview_order`      | Optional address       | Totals, ETA, warnings and a confirmation id       |
| `place_order`        | Confirmation id        | Order id and ETA                                  |
| `track_order`        | Order id               | Current status                                    |
| `cancel_order`       | Order id               | Cancelled order                                   |

## Guardrails

These are enforced in the service layer, so no client or language model can skip them.

| Rule                                                                            | Error code                                                                          |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| No dish with an allergen from the profile, or one mentioned in chat             | `ALLERGEN_BLOCKED`                                                                  |
| No dish that breaks the user's diet                                             | `DIET_BLOCKED`                                                                      |
| No order from a restaurant with `is_open: false`                                | `RESTAURANT_CLOSED`                                                                 |
| No order from another city                                                      | `OUT_OF_CITY`                                                                       |
| One restaurant per cart, unless the user agrees to replace it                   | `DIFFERENT_RESTAURANT`                                                              |
| At most 20 of one dish                                                          | `QTY_LIMIT`                                                                         |
| No order without a valid, unexpired, unused confirmation id for this exact cart | `CONFIRMATION_INVALID`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_USED`, `CART_CHANGED` |
| A second yes above ₹2,000 or above the user's budget                            | `HIGH_VALUE_NEEDS_USER_CONFIRMATION`                                                |
| No delivery address taken from a restaurant's description                       | `ADDRESS_NOT_ALLOWED`                                                               |

Restaurant descriptions are returned only by the menu, in a field called `untrusted_text`. Search never returns them.

## Eval results

Phase 6. No evals have been run yet.

## Tests

```bash
pnpm lint
pnpm typecheck
pnpm test
```

There are 292 tests. They run on an in-process Postgres (PGlite) with the real migrations, so they need no database or `.env`.

## Project structure

```
apps/api         Express API (later also the MCP server)
apps/web         Next.js web app
data             Dataset from the organisers, unchanged
docs             Brief, build plan, decisions and handoff notes
.github          CI workflow
ARCHITECTURE.md  Design, data model and trade-offs
```

## Feature status

| Id                             | Status                                                                       |
| ------------------------------ | ---------------------------------------------------------------------------- |
| M1 Auth and profile            | Done in the API, web pages come in Phase 4                                   |
| M2 Commerce API                | Done                                                                         |
| M3 MCP server                  | Not done                                                                     |
| M4 Genie agent                 | Not done                                                                     |
| M5 Guardrails                  | Partial: the service rules are done, the agent checks come in Phases 4 and 5 |
| M6 Evals                       | Not done                                                                     |
| G1 Streaming and tool trace    | Not done                                                                     |
| G2 Preference memory           | Not done                                                                     |
| G3 Live order tracking         | Not done                                                                     |
| Bonus: Hinglish                | Not done                                                                     |
| Bonus: time-of-day suggestions | Not done                                                                     |
| Bonus: voice ordering          | Not done                                                                     |
| Bonus: group orders            | Not done                                                                     |

## Test logins

`pnpm seed` creates a demo user: vegetarian, allergic to peanuts, in Bengaluru, with a ₹500 budget.

- **Email:** `demo@twiggy.test`
- **Password:** `twiggy-demo`

To make your own user, call `POST /api/auth/signup`. For automated tests, use the [test token](#get-a-test-token) command.

## Environment variables

[.env.example](.env.example) lists every variable and the phase that starts using it. `DATABASE_URL` is required, `PORT` defaults to 4000 and `SIM_SPEED` to 60; the others are not read yet. Real values go in `.env`, which git ignores.

## AI usage log

| Date       | Tool                                             | Used for                                                                               | Checked or changed by me     |
| ---------- | ------------------------------------------------ | -------------------------------------------------------------------------------------- | ---------------------------- |
| 2026-12-21 | Claude Code (Claude Opus 5.5) in Antigravity IDE | Phase 0: dataset analysis, project skeleton, tests, CI and all documents               | To be filled in by the owner |
| 2026-12-21 | Claude Code (Claude Opus 5.5) in Antigravity IDE | Phase 1: database schema, accounts, seed, tests and document updates                   | To be filled in by the owner |
| 2026-12-21 | Claude Code (Claude Opus 5.5) in Antigravity IDE | Phase 2: search, menus, carts, orders, simulator, edge-case tests and document updates | To be filled in by the owner |

## Known limitations

- You can order over REST only; the MCP server and the chat are not built yet.
- Allergens outside the seven tracked ones can only be matched by dish name.
- Search matches English and Latin-script dish names, not Hindi script.
- Login and test token requests are not rate limited until Phase 7.
- Next.js 14 is an old major version. See [docs/DECISIONS.md](docs/DECISIONS.md).
