# Decisions

One line each: what we chose, and why.

| Date       | Phase | Decision                                                                | Reason                                                                                |
| ---------- | ----- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 2026-12-21 | 0     | ETA = prep + travel, without the 5 minute handover from the build plan  | The official brief and the dataset README both define it this way, and the brief wins |
| 2026-12-21 | 0     | Spice level is 0-5, not 1-5                                             | 430 dishes have 0, so a 1-5 check would break the seed                                |
| 2026-12-21 | 0     | `budget` is optional in `POST /api/eval/token`                          | 39 of the 40 sample profiles do not send one                                          |
| 2026-12-21 | 0     | Allergens mentioned in chat are stored on the cart                      | One mention then protects every later step, not only one tool call                    |
| 2026-12-21 | 0     | Another user's confirmation id gives the same error as an unknown id    | The error must not reveal that the id exists                                          |
| 2026-12-21 | 0     | One Express app serves both the API and `/mcp`                          | One service to deploy, and both use the same service layer                            |
| 2026-12-21 | 0     | Next.js stays on 14.2.35                                                | The plan fixes the stack at 14; this is the newest 14.x on npm                        |
| 2026-12-21 | 0     | CI runs on Node 20                                                      | Matches the plan                                                                      |
| 2026-12-21 | 0     | Dataset files are committed byte for byte (`-text` in `.gitattributes`) | Git would otherwise rewrite the CSV line endings                                      |

## Still open

| Decide in | Question                                                                                             | Suggested answer                                                                                                                  |
| --------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Phase 2   | Should `open_hours` block an order, or only `is_open: false`?                                        | Only `is_open` blocks. If judges test at 9 AM, blocking by hours would close 108 of 120 restaurants. Show the hours as a warning. |
| Phase 2   | Does "under ₹150" include delivery fee and tax?                                                      | Yes, compare with the final total, and keep fees small enough that the sample intents can still pass                              |
| Phase 3   | Should going over the user's budget, but under ₹2,000, block `place_order` until it is acknowledged? | Yes, as planned. This is stricter than the brief, so the error must say clearly how to continue.                                  |
