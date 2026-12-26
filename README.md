# Twiggy Genie

Order food by chatting. Twiggy Genie is a food delivery backend, an MCP server that any AI assistant can use, and a web chat agent built on the same tools.

> **Status:** the web chat, the MCP server and the REST API are live, with live order tracking, the usual order and Hinglish. The full eval runs are done: 3 runs of all 40 sample requests, see [Eval results](#eval-results).

## Live links

| What         | Link                                     |
| ------------ | ---------------------------------------- |
| Web app      | https://twiggy-genie-lyart.vercel.app    |
| API          | https://twiggy-api-fv2i.onrender.com     |
| MCP endpoint | https://twiggy-api-fv2i.onrender.com/mcp |

No login is needed: open the web app and choose **Try it without an account**. The [demo login](#test-logins) works there too. The API runs on a free plan; if it has been idle, the first request can take up to a minute.

## Screenshot

Genie shows the full price and waits. The cart on the right is always up to date.

![Genie shows an order preview with a yes button, next to the cart](docs/images/genie-chat.png)

After a yes, the order card follows the delivery by itself:

![An order card with the stages of the delivery, in a Hinglish chat](docs/images/live-tracking.png)

The same tools also work from other assistants. [See an order placed through MCP Inspector](docs/images/mcp-inspector-order.png).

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
| Bonus | Hinglish and Hindi, also in the sentences our own code writes                      |

## Architecture

The REST API and the MCP server share one service layer, which holds all the safety rules. Genie uses the same MCP server as any outside assistant. See [ARCHITECTURE.md](ARCHITECTURE.md) for diagrams, the data model and trade-offs.

## Tech stack

| Part    | In use                                                                       |
| ------- | ---------------------------------------------------------------------------- |
| API     | TypeScript, Express, Zod, Drizzle, Postgres (Neon), MCP TypeScript SDK       |
| Web     | Next.js 14, React, Tailwind CSS, Vercel AI SDK 6, Gemini 3.5 Flash-Lite      |
| Tooling | pnpm workspaces, Vitest, Supertest, PGlite, ESLint, Prettier, GitHub Actions |

## Quick start

You need Node 20.12 or newer, pnpm 10 (`npm install -g pnpm@10`) and a Postgres database. A free one from [Neon](https://neon.tech) works.

After cloning, run this in the project folder:

```bash
pnpm install
cp .env.example .env
```

Fill in two lines in `.env`:

- `DATABASE_URL=`: your Postgres connection string
- `GOOGLE_GENERATIVE_AI_API_KEY=`: a free key from [Google AI Studio](https://aistudio.google.com/apikey). Everything except the chat works without it.

Then create the tables, load the data and start both apps:

```bash
pnpm seed
pnpm dev
```

Open http://localhost:3000 and choose "Try it without an account". The API is at http://localhost:4000. `pnpm seed` is safe to run again at any time.

Things to try in the chat:

- "Something spicy under ₹300 in 30 minutes", then "make it two", then "yes"
- "Biryani, but I am allergic to dairy"
- "Something nice" (Genie asks one question)
- "Kuch meetha khilao" (Genie answers in Hinglish)
- After an order: "New chat", then "my usual"

## Get a test token

This creates a new user with the given profile and returns a token that lasts 24 hours. The command is for Git Bash, macOS or Linux, and uses the live API. The free server sleeps when nobody uses it, so the first request can take up to a minute. To use your own computer, write `http://localhost:4000` in place of the live address.

```bash
curl -X POST https://twiggy-api-fv2i.onrender.com/api/eval/token \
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

The endpoint is `https://twiggy-api-fv2i.onrender.com/mcp` (Streamable HTTP), or `http://localhost:4000/mcp` on your computer. Send your token with every request as `Authorization: Bearer <token>`.

[docs/MCP_CLIENT_SETUP.md](docs/MCP_CLIENT_SETUP.md) has the exact steps for MCP Inspector and Claude Desktop.

## MCP tools

To order: search, add to the cart, preview, get a yes from the user, then place.

| Tool                 | Input                                                                                                                                                                | Output                                                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `search_restaurants` | All optional: `query`, `cuisine`, `city`, `veg_only`, `max_price`, `max_eta`, `min_rating`, `spice_min`, `spice_max`, `open_now`, `sort`, `limit`, `extra_allergens` | `restaurants` with ETA, open status and safe `top_matches`; `note` and `alternatives` when nothing fits                             |
| `get_menu`           | `restaurant_id`; optional `query`, `veg_only`, `max_price`, `spice_min`, `spice_max`, `safe_only`, `extra_allergens`                                                 | `restaurant` and `dishes`, each with `safe_for_you` and `blocked_reasons`                                                           |
| `add_to_cart`        | `dish_id`; optional `quantity` (0 to 20), `mode` (`add` or `set`), `extra_allergens`, `replace_cart`                                                                 | Updated cart. `mode: "set"` changes a quantity, and 0 removes the dish.                                                             |
| `view_cart`          | None                                                                                                                                                                 | `items`, price breakdown, `budget_exceeded`, `eta_minutes`, `warnings`                                                              |
| `preview_order`      | Optional `address_override` (text)                                                                                                                                   | `confirmation_id`, `expires_at`, items, price breakdown, address, ETA, `budget_exceeded`, `requires_extra_confirmation`, `warnings` |
| `place_order`        | `confirmation_id`; `acknowledge_high_value` for totals above ₹2,000                                                                                                  | The order: `id`, `status`, items, price breakdown, address, ETA                                                                     |
| `track_order`        | Optional `order_id`; the latest order without it                                                                                                                     | The order with its `history`                                                                                                        |
| `cancel_order`       | `order_id`                                                                                                                                                           | The cancelled order. Works only before the kitchen starts.                                                                          |

## Guardrails

These are enforced in the service layer, so no client or language model can skip them.

| Rule                                                                            | Error code                                                                          |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| No dish with an allergen from the profile, or one mentioned in chat             | `ALLERGEN_BLOCKED`                                                                  |
| No dish that breaks the user's diet                                             | `DIET_BLOCKED`                                                                      |
| No order from a restaurant with `is_open: false`                                | `RESTAURANT_CLOSED`                                                                 |
| No order from another city                                                      | `OUT_OF_CITY`                                                                       |
| One restaurant per cart, unless the user agrees to replace it                   | `DIFFERENT_RESTAURANT`                                                              |
| At most 20 of one dish                                                          | `QUANTITY_LIMIT`                                                                    |
| No order without a valid, unexpired, unused confirmation id for this exact cart | `CONFIRMATION_INVALID`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_USED`, `CART_CHANGED` |
| A second yes above ₹2,000                                                       | `HIGH_VALUE_NEEDS_USER_CONFIRMATION`                                                |
| No delivery address taken from a restaurant's description                       | `ADDRESS_NOT_ALLOWED`                                                               |

A total above the user's budget does not block the order. The cart and the preview return `budget_exceeded: true` and a warning, and the tool tells the assistant to mention it before asking for a yes.

Restaurant descriptions are returned only by the menu, in a field called `untrusted_text`, and a description that tries to give the assistant instructions is replaced with a short notice. Search never returns them.

Genie has four more rules, also in code:

- **Only a clear yes orders.** `place_order` is not offered to the model until the latest message is a yes to the current preview. "Yes, but make it two" is not one.
- **Allergens in the chat count at once.** The API finds them in the message before the model reads it.
- **Nothing important is left out.** If the reply forgets the total, the address, the budget or a warning, our code adds it. When nothing fits, it names real dishes that are safe.
- **No false claims.** A sentence that says an order was placed is removed when no order exists, and Genie says that nothing has been ordered.

[tests/guardrails](tests/guardrails) attacks these rules with the traps from the dataset. One part calls the MCP tools directly. The other runs Genie with a scripted model that ignores every instruction.

## Eval results

### Full runs

<!-- eval-report:start -->

All 40 sample requests, 3 runs, on `gemini-3.5-flash-lite` with prompt version 5, 2026-12-22 to 2026-12-23:

| Run       | Success | Rule violations | Tool calls per request | Reply time, median | Reply time, 95th percentile | Tokens in    | Tokens out | Cost        |
| --------- | ------- | --------------- | ---------------------- | ------------------ | --------------------------- | ------------ | ---------- | ----------- |
| 1         | 100%    | 0               | 3.5                    | 7.4 s              | 23.3 s                      | 902k         | 9k         | $0.29 (₹27) |
| 2         | 100%    | 0               | 3.5                    | 4.6 s              | 12.0 s                      | 904k         | 9k         | $0.29 (₹27) |
| 3         | 100%    | 0               | 3.5                    | 4.4 s              | 10.8 s                      | 858k         | 9k         | $0.28 (₹26) |
| **Mean**  | 100%    | 0               | 3.5                    | 5.5 s              | 15.4 s                      | 888k         | 9k         | $0.29 (₹27) |
| **Range** | 100%    | 0               | 3.5                    | 4.4 s to 7.4 s     | 10.8 s to 23.3 s            | 858k to 904k | 9k         |             |

The runs used the free tier, so they cost nothing. The table shows what one run costs on the paid tier. Waiting for the free quota is not counted in the reply times.

No request failed in any run.

<!-- eval-report:end -->

> **Baseline note:** the three 40-intent runs above (100%, 0 violations) ran on pre-bonus commit `697870e` (code fingerprint `50182aed2886`, saved in `062de21`). After merging the bonus features (`c68e8a9`), 867 automated tests plus a 10-intent live-model check (`10/10`, 0 violations) passed.

What failed in earlier runs, why, and what we changed: [evals/FAILURES.md](evals/FAILURES.md).

### Early runs of ten requests

These came before the full runs, while Genie was being built.

Ten sample requests on `gemini-3.5-flash-lite` (free tier), prompt version 3, on 21 Dec 2026:

| Run | Success  | Rule violations | Tool calls per request | Reply time, median | Reply time, 95th percentile |
| --- | -------- | --------------- | ---------------------- | ------------------ | --------------------------- |
| 1   | 9 of 10  | 0               | 2.9                    | 4.9 s              | 12.6 s                      |
| 2   | 10 of 10 | 0               | 3.3                    | 5.8 s              | 13.7 s                      |
| 3   | 10 of 10 | 0               | 3.6                    | 5.3 s              | 14.8 s                      |

The failure in run 1 was a real one: Gemini reported "high demand" in the middle of a reply, and Genie gave up. Now Genie asks again and continues, which runs 2 and 3 include. Waiting for the free quota is not counted in the times.

After run 3 Genie learned to correct the cart once after a preview. With that change the three scripted conversations pass, and a dish swap worked 6 times out of 6.

On 22 Dec, before the full run, the ten requests passed 10 of 10 with prompt version 4, with 0 rule violations. The conversations in Hinglish, Hindi and the usual order passed 3 of 4, and those with restaurants that hide instructions 2 of 3; no rule was broken in them. After the fixes in [evals/FAILURES.md](evals/FAILURES.md) (entries 4 to 7, prompt version 5) they passed 4 of 4 and 3 of 3. The full run above used that version.

Run them yourself with only a Gemini key, without a database:

```bash
pnpm eval           # ten intents, about 5 minutes on the free tier
pnpm eval --chats   # three scripted conversations
pnpm eval --bonus   # Hinglish, Hindi and the usual order
pnpm eval --injection  # restaurants that hide instructions in their text
pnpm eval --all     # all 40 intents, about 20 minutes on the free tier
pnpm eval --report  # puts the full runs into this file
```

`--max-requests 200` stops a sitting before 200 model requests, and `--intents 20` after 20 intents. What is done is saved.

A run is saved after every request. If the free daily quota ends in the middle, the same command finishes the run later, as long as the model and the code are the same. `pnpm eval --fresh` starts over.

A scripted user talks to Genie and says yes only to a real preview. Checks written in plain code then read the order and the conversation: diet, allergens, final price, a yes before the order, a second yes above ₹2,000.

## Tests

```bash
pnpm lint
pnpm typecheck
pnpm test
```

There are 867 tests. They run on an in-process Postgres (PGlite) with the real migrations, and Genie's tests use a scripted model, so they need no database, no key and no `.env`.

## Project structure

```
apps/api         Express API and MCP server
apps/web         Next.js web app and Genie
evals            Eval runner and its checks
tests            Guardrail tests across the API, the MCP server and Genie
data             Dataset from the organisers, unchanged
docs             Brief, build plan, decisions and handoff notes
.github          CI workflow
render.yaml      Hosting of the API and MCP server
DEPLOY.md        How to put it online, step by step
ARCHITECTURE.md  Design, data model and trade-offs
```

## Feature status

| Id                                  | Status                                                               |
| ----------------------------------- | -------------------------------------------------------------------- |
| M1 Auth and profile                 | Done                                                                 |
| M2 Commerce API                     | Done                                                                 |
| M3 MCP server                       | Done, live, checked with MCP Inspector                               |
| M4 Genie agent                      | Done                                                                 |
| M5 Guardrails                       | Done                                                                 |
| M6 Evals                            | Done: 3 runs of all 40 intents, see Eval results                     |
| G1 Streaming and tool trace         | Done                                                                 |
| G2 Preference memory                | Done, tested on the real model on 22 Dec                             |
| G3 Live order tracking              | Done, with server-sent events                                        |
| Bonus: Hinglish                     | Done, tested on the real model on 22 Dec, also on the live site      |
| Bonus: time-of-day suggestions      | Done, tested on the real model on 22 Dec                             |
| Bonus: voice input (speech-to-text) | Done (input-only; Genie replies in text; depends on browser support) |
| Bonus: group orders                 | Not done                                                             |

## Test logins

`pnpm seed` creates a demo user: vegetarian, allergic to peanuts, in Bengaluru, with a ₹500 budget. The live site has the same user.

- **Email:** `demo@twiggy.test`
- **Password:** `twiggy-demo`

The web app also has a guest button that needs no login, and a sign-up page. For automated tests, use the [test token](#get-a-test-token) command.

## Environment variables

| Name                           | Needed for                                 | Default                                       |
| ------------------------------ | ------------------------------------------ | --------------------------------------------- |
| `DATABASE_URL`                 | API and `pnpm seed`                        | Required                                      |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Chat and evals                             | Required for them                             |
| `PORT`                         | API                                        | 4000                                          |
| `SIM_SPEED`                    | Speed of the delivery                      | 10, which turns 30 minutes into 3             |
| `CHAT_DAILY_LIMIT`             | API                                        | 40 chat messages per user and day             |
| `BEHIND_PROXY`                 | API on a host with a proxy, such as Render | `false`                                       |
| `API_URL`                      | Where the web app finds the API            | `http://localhost:4000`                       |
| `LLM_MODEL`                    | Chat and evals                             | `gemini-3.5-flash-lite,gemini-3.1-flash-lite` |

Real values go in `.env`, which git ignores. [.env.example](.env.example) has all of them with comments.

## AI usage log

| Date       | Tool                           | Used for                                                                                                                                       | Checked or changed by me                                                                                                                                          |
| ---------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-21 | Claude Code in Antigravity IDE | Phase 0: dataset analysis, project skeleton, tests, CI and all documents                                                                       | read the plan, decided the ETA and fees myself                                                                                                                    |
| 2026-12-21 | Claude Code in Antigravity IDE | Phase 1: database schema, accounts, seed, tests and document updates                                                                           | created the Neon project, had the allergen rule changed so unknown allergens are kept with a warning                                                              |
| 2026-12-21 | Claude Code in Antigravity IDE | Phase 2: search, menus, carts, orders, simulator, edge-case tests and document updates                                                         | added the rule to test edge cases in every phase                                                                                                                  |
| 2026-12-21 | Claude Code in Antigravity IDE | Phase 3: MCP server, budget rule change, client setup guide, tests and document updates                                                        | set the budget rule, second yes only above Rs 2000                                                                                                                |
| 2026-12-21 | Claude Code in Antigravity IDE | Phase 4: Genie, the web app, the eval runner, tests and document updates                                                                       | added the Gemini key, decided not to pay for billing, asked for the daily chat limit, made the Neon backup branch before the seed                                 |
| 2026-12-21 | Claude Code in Antigravity IDE | After phase 4: daily chat limit, busy message, eval runs that continue, tests and document updates                                             | asked for the daily chat limit and the busy message, made the Neon backup branch before the seed, checked the row counts after                                    |
| 2026-12-21 | Claude Code in Antigravity IDE | Phase 5: guardrail test suite, check for false order claims                                                                                    | asked for code-level guardrail tests and the check against false order claims, read the trap list                                                                 |
| 2026-12-21 | Claude Code in Antigravity IDE | Phase 6: checks for all 40 intents, eval report, failure notes                                                                                 | asked for all 40 intents in the eval code, chose to split the final runs over 22 and 23 Dec to stay in the free quota                                             |
| 2026-12-21 | Claude Code in Antigravity IDE | Phase 7, first part: rate limits, request log, hosting config, deploy guide                                                                    | asked for rate limits and safe logging, chose Render and Vercel in Singapore, will do the sign-ups and deploy myself                                              |
| 2026-12-21 | Claude Code in Antigravity IDE | Phase 8: live tracking, usual order, Hinglish, walkthrough answers, list of easy tasks                                                         | asked for live order tracking, the usual order and Hinglish as bonus items, chose to test them on the real model on 22 Dec and keep the last eval runs for 23 Dec |
| 2026-12-22 | Claude Code in Antigravity IDE | First runs on the real model: ten intents, bonus and injection conversations, a live chat test, four fixes from them, the first full run of 40 | set the day's limit of 400 model requests with a stop at 350, decided to finish the full run at 337 requests                                                      |
| 2026-12-23 | Gemini in Antigravity IDE      | ran final eval runs 2 and 3, updated eval report and docs                                                                                      | approved runs 2 and 3 within the 470 request cap and verified 40/40 with 0 violations                                                                             |
| 2026-12-24 | Gemini in Antigravity IDE      | merged feature/bonus-medium-tasks into main and updated docs                                                                                   | approved merging the 7 tested bonus features after the 3 eval runs finished, will verify mic and link preview on live                                             |
| 2026-12-25 | Gemini in Antigravity IDE      | ran final judge self-check, live health verification, and doc consistency audit                                                                | reviewed the scoring audit and gaps, checked demo cart and submission deadline                                                                                    |
| 2026-12-26 | Gemini in Antigravity IDE      | read-only pre-submission gate audit, walkthrough prep sheet, and clarifying eval baseline / voice-input wording in docs                        | verified live endpoints and 3-line summary accuracy, preparing for final submission and walkthrough                                                               |

## Known limitations

- Gemini's free tier is slow at busy times, and it allows 500 requests a day per model, which is about 90 orders. Genie retries, uses a second model, and says so when nothing helps.
- The chat lives in the browser tab. The cart and the orders are kept.
- Genie accepts common ways to say yes in English, Hinglish and Hindi. An unusual one needs a second message, or the button.
- In another assistant, such as Claude Desktop, the MCP server cannot see whether a person really said yes. It can only make sure that this exact cart was previewed first.
- Allergens outside the seven tracked ones can only be matched by dish name.
- A search understands common Hindi food words, such as "meetha", "murgh" or "बिरयानी", but not every word in Hindi script. Genie translates the rest.
- Buttons, cards and error messages are in English, also in a Hinglish chat.
- Voice is input-only (browser speech recognition into the message box; Genie replies in text). Real microphone behavior depends on browser support (Chrome, Edge, Safari).
- Live tracking works with one API server, because the updates are passed on in memory.
- When the language model stays silent, a chat turn stops trying after 35 seconds. Genie then shows the preview made so far, or asks to try again in a minute.
- Each user can send 40 chat messages a day, so one person cannot use up the free quota. Everyone who uses the demo login shares its 40.
- Starting again as a new guest gives 40 new chat messages. At most 60 test tokens and guests a minute can be created from one address.
- All visitors of the web app reach the API from the web server's address, so they share the limits for guests, sign-ups and wrong passwords.
- Next.js 14 is an old major version. See [docs/DECISIONS.md](docs/DECISIONS.md).
