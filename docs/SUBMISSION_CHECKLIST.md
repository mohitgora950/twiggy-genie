# Submission checklist

What to hand in, which links to use, and what to check on the last day. The plan is to submit on 27 Dec; check the exact deadline on the form. The live site must keep working until 31 January.

## What goes into the form

| Field                      | What to put in                                    |
| -------------------------- | ------------------------------------------------- |
| GitHub repository link     | https://github.com/mohitgora950/twiggy-genie      |
| Live link                  | https://twiggy-genie-lyart.vercel.app             |
| What you built, in 3 lines | Your own three lines; a draft to start from below |

Draft of the three lines. Change them into your own words:

1. **What it does:** Twiggy Genie lets people order food by chatting, in English, Hinglish or Hindi, on our web app or from any MCP assistant, and it never orders without a preview and a yes.
2. **How it is built:** an Express and Postgres API and an MCP server share one service layer that enforces allergens, diet, a second yes above ₹2,000 and single-use confirmation ids in code. Genie is a Next.js chat on Gemini that uses the same MCP tools, and an eval script checks all 40 sample requests.
3. **What I would do next:** voice output (text-to-speech), Redis pub/sub for multi-server tracking, group orders from a shared link, and a paid model plan, so the chat has no daily limit.

## Links to have ready

The judges find all of these in the README, but have them at hand for the form and the walkthrough:

| What                        | Link                                                                   |
| --------------------------- | ---------------------------------------------------------------------- |
| Web app                     | https://twiggy-genie-lyart.vercel.app                                  |
| API health                  | https://twiggy-api-fv2i.onrender.com/health                            |
| MCP endpoint                | https://twiggy-api-fv2i.onrender.com/mcp                               |
| How to get a test token     | https://github.com/mohitgora950/twiggy-genie#get-a-test-token          |
| Eval results                | https://github.com/mohitgora950/twiggy-genie#eval-results              |
| Architecture                | https://github.com/mohitgora950/twiggy-genie/blob/main/ARCHITECTURE.md |
| MCP client setup            | [MCP_CLIENT_SETUP.md](MCP_CLIENT_SETUP.md)                             |
| Answers for the walkthrough | [WALKTHROUGH.md](WALKTHROUGH.md)                                       |

## Last checks before you submit

Do them after 13:30 IST, when the free Gemini requests are back. Tick each one.

- [ ] **CI is green** on the newest commit: https://github.com/mohitgora950/twiggy-genie/actions
- [ ] **The live API runs that commit:** https://twiggy-api-fv2i.onrender.com/health shows the same `version` as `git log -1 --format=%h`.
- [ ] **The web app works without you:** in a private window and on a phone with mobile data, choose "Try it without an account", send "Something spicy under ₹300 in 30 minutes", then "yes", and watch the order card reach "Delivered". This is task 1 in [EASY_TASKS.md](EASY_TASKS.md).
- [ ] **The demo login works** on the live site: `demo@twiggy.test`, `twiggy-demo`.
- [ ] **The test token and MCP work:** run the `curl` under "Get a test token" in the README, then part 4 of [MCP_CLIENT_SETUP.md](MCP_CLIENT_SETUP.md) with that token. You must see 8 tools.
- [ ] **The repo is public:** open the repo link in a private window.
- [x] **No secrets:** the `secrets` check in CI is green (it scans the whole history), and `git log --all --oneline -- .env` prints nothing.
- [x] **Commits on every day:** `git log --format=%ad --date=short | sort -u` lists 21 to 26 Dec (six consecutive days).
- [ ] **The README is true today:** the status line, the eval table says "3 runs", the feature status, the number of tests (`pnpm test` prints it), the known limitations, and your own lines in the AI usage log.
- [x] **`evals/FAILURES.md`** has a line for every full run.
- [ ] **The monitors are Up** in UptimeRobot, for `/health` and for the web app.
- [ ] **Two-factor login is on** for Vercel and GitHub.
- [ ] **You can answer the walkthrough questions** in your own words: why the confirmation id lives in code, how Genie decides to ask or act, and one eval failure and what you changed.

## After you submit

- Do not run evals while the judges may be testing. The chat and the evals share the same 500 free requests a day.
- Keep Render, Vercel, Neon, the Gemini key and the UptimeRobot monitors as they are until 31 January.
- Push only fixes, and only with green checks. Render deploys a push to `main` after the checks pass; Vercel deploys it at once.
- If the site goes down, follow [If something goes wrong](EASY_TASKS.md#if-something-goes-wrong).
