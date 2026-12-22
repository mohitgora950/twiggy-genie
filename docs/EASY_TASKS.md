# Easy tasks for 23 to 27 December

Everything here is for you alone, without AI help. Every step says what to open and what to type. First the two final eval runs, the README numbers and the clean-up on 23 December, then the accounts and the monitor, then twelve small, real improvements, the most useful first. Nothing in tasks 1 to 12 is needed for the project to work. Tasks 4, 5 and 7 to 11 were tried out once on 21 December, with tests and a build, and then removed again, so the steps are known to work.

| Day    | Tasks                                                                                                                                                                                                                                                          |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 23 Dec | [The final eval runs](#the-final-eval-runs-on-23-december), [the README numbers](#put-the-numbers-into-the-readme), [the clean-up](#clean-up-the-test-users), [the monitor](#keep-the-site-awake), [two-factor login](#turn-on-two-factor-login), then 1 and 3 |
| 24 Dec | 2, 4 and 5                                                                                                                                                                                                                                                     |
| 25 Dec | 6 and 7                                                                                                                                                                                                                                                        |
| 26 Dec | 8, 9, 10 and 11                                                                                                                                                                                                                                                |
| 27 Dec | 12, then [SUBMISSION_CHECKLIST.md](SUBMISSION_CHECKLIST.md)                                                                                                                                                                                                    |

Task 2 waits until 24 Dec because the two eval runs use about 455 of the 500 free Gemini requests of 23 Dec, and ten orders need about 55 more. If something breaks on any day, see [If something goes wrong](#if-something-goes-wrong).

## Before you start

**Do not change code while the final evals are running.** Tasks 8 and 9 change `apps/web/lib`, and an eval run cannot continue after that. Do them only when the last full run is finished and saved.

**The same steps for every code task:**

1. Open the project folder in a terminal and get the newest version: `git pull`
2. Make the change.
3. Run `pnpm format`, then `pnpm lint`, `pnpm typecheck` and `pnpm test`. All must pass.
4. Look at it in the browser: `pnpm dev`, then open http://localhost:3000
5. Commit and push:

   ```bash
   git add .
   git status
   git commit -m "THE MESSAGE FROM THE TASK"
   git push
   ```

   Read the list from `git status` before the commit. The file `.env` must never be in it.

6. Wait until the checks on GitHub are green.
7. Add a line to the AI usage log in the README if an AI tool helped you.

If something breaks and you do not know why, `git restore .` takes back every change that is not committed.

---

## The final eval runs on 23 December

Two runs of all 40 intents, after 13:30 IST, when the free Gemini requests of the day come back. Together with the run of 22 December they make the three runs in the README. One full run needs about 230 requests: the run of 22 December needed 227.

**Rules**

- **No code change before both runs are saved.** The report only counts runs of the same code. The folders that count are `apps/api/src`, `apps/api/drizzle`, `apps/web/lib`, `evals/src` and `data`. Changes to the README and other documents are fine.
- **Stay under 470 requests in the day.** Gemini allows 500 a day for `gemini-3.5-flash-lite`. The evals use only this model. The web chat uses it too, and switches to `gemini-3.1-flash-lite` when it is used up, so judges can still chat. The two limits below add up to 470.
- **Do not chat on the live site yourself until both runs are saved.** Every chat message uses the same free requests.
- **The evals do not touch Neon.** They start their own database inside the process. Only the Gemini key from `.env` is used.
- **Never add `--fresh`** unless you want to throw a started run away.

**Steps**

1. Open Git Bash in the project folder and get the newest version:

   ```bash
   git pull
   git status
   ```

   `git status` must say "nothing to commit, working tree clean".

2. Check that no code changed since the run of 22 December. This must print `697870e`, the commit that run used:

   ```bash
   git log -1 --format=%h -- apps/api/src apps/api/drizzle apps/web/lib evals/src data
   ```

   If it prints another commit, the run of 22 December no longer counts. Do the two runs anyway; the README will then show two runs instead of three.

3. Start run 2. It takes about 25 minutes, because the runner waits to stay under 15 requests a minute:

   ```bash
   pnpm eval --all --max-requests 240
   ```

   At the end it prints a summary with `success: 40` (or fewer), and two lines like these. Write both down:

   ```text
   Model requests in this sitting: 227.
   Saved as evals/results/2026-12-23T08-41-07-512Z.json. Commit it with: git add -f evals/results/2026-12-23T08-41-07-512Z.json
   ```

4. Start run 3 with a smaller limit:

   ```bash
   pnpm eval --all --max-requests 230
   ```

   Write down its two lines too.

**If a run stops early**

Every finished intent is saved in `evals/results/unfinished-*.json`, and the same command goes on where it stopped. Do not delete that file.

| What it says at the end                                             | What to do                                                                                                                                                                  |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Stopped before intent 37: the limit of 240 model requests.`        | The day's 470 are planned out. Run the same command on 24 Dec after 13:30 IST with a small limit, for example `pnpm eval --all --max-requests 60`. It goes on at intent 37. |
| `Stopped before intent 37: daily quota.`                            | The free requests are used up, for example by chats on the live site. Run the same command on 24 Dec after 13:30 IST.                                                       |
| `The run from ... is not finished, and the code has changed since.` | A code file changed. Undo it with `git restore .`, check step 2 again, then run again.                                                                                      |
| `TOO_MANY_REQUESTS`, `status 503` or "high demand"                  | Nothing to do. The run waits and asks again by itself.                                                                                                                      |
| The window was closed, or the computer went to sleep                | Run the same command again. Only the intent that was running is lost.                                                                                                       |
| Run 2 is not finished, and you start the run 3 command              | It finishes run 2 first and then stops. Start it once more for run 3.                                                                                                       |

Until both runs are saved, change no code and do not do tasks 8 and 9.

## Put the numbers into the README

5. Write the table:

   ```bash
   pnpm eval --report
   ```

   It replaces the part of `README.md` between `<!-- eval-report:start -->` and `<!-- eval-report:end -->`, and prints the same table. The first line must say "3 runs". Do not change the table by hand.

6. Change these lines by hand, with the numbers from the table:
   - `README.md`, the status line at the top: replace "The first full eval run on the real model is done: 40 of 40 sample requests, 0 rule violations, on 22 Dec; see Eval results. Two more full runs follow on 23 Dec." with "The full eval runs are done: 3 runs of all 40 sample requests, see [Eval results](#eval-results)."
   - `README.md`, feature status: change the M6 row to "Done: 3 runs of all 40 intents, see Eval results".
   - `evals/FAILURES.md`, under "Full runs": replace "Runs 2 and 3, 23 Dec: to be filled in." with one line for each run, in the same form as run 1. For each failure, write the intent number and what went wrong. "Cause: not known yet" is fine. Also change the status line at the top of that file.
   - `docs/PROJECT_CONTEXT.md`: in the status table, set M6 to "Done: 3 full runs on the real model, 22 and 23 Dec". Change "Last updated" at the top to today.

7. Check and commit. Put in the two file names from steps 3 and 4:

   ```bash
   pnpm format
   pnpm lint
   git add -f evals/results/FIRST-FILE.json evals/results/SECOND-FILE.json
   git add README.md evals/FAILURES.md docs/PROJECT_CONTEXT.md
   git status
   git commit -m "docs(evals): add the two final runs of 23 Dec"
   git push
   ```

   `git status` must list only these files. `.env` must never be in it.

8. Open https://github.com/mohitgora950/twiggy-genie/actions and wait until the newest run is green. Render deploys only after that. Then open https://twiggy-api-fv2i.onrender.com/health; `version` must be the first 7 letters of your commit (`git log -1 --format=%h`).

## Clean up the test users

Every test token and every guest chat on the live site makes a user in the live database. This removes them, with their carts and orders. Users with a password, like the demo user, always stay. Do it after the eval runs, in the evening of 23 Dec.

1. In the Neon console, open the project, then **Branches**, then **Create branch**. Name it `backup-before-cleanup`, take the main branch as the parent, and keep the current data. This is your undo.
2. Since step 5 of [DEPLOY.md](../DEPLOY.md), your `.env` points at the `dev` branch. For this one command you need the main branch: in Neon, open **Connect**, choose the main branch, and copy the connection string.
3. Paste it into Git Bash without it showing on screen or staying in the history. Type the first line and press Enter. Then paste with Shift+Insert, or a right click and **Paste**, and press Enter. Nothing appears while you paste; that is right. Then type the second line:

   ```bash
   read -rs DATABASE_URL
   export DATABASE_URL
   ```

   From now on, in this window only, the commands use this database instead of the one in `.env`.

4. List the test users made before a time you choose. Take a time before the judges start, for example 20:00 on 23 Dec. Users made later stay. This only lists them:

   ```bash
   pnpm cleanup --before 2026-12-23T20:00+05:30
   ```

   It prints one line per user and ends with "Nothing was deleted." Check that the number looks right. On the morning of 22 Dec it was 10 users with 6 orders. Every test token and guest chat since then adds one user, so a few dozen is normal.

5. Only if the list looks right, delete them:

   ```bash
   pnpm cleanup --before 2026-12-23T20:00+05:30 --yes
   ```

6. Run step 4 again. It must say "0 test users".
7. Close Git Bash, so that the main branch's connection string is gone. Then open the live site, log in as `demo@twiggy.test` with `twiggy-demo`, and check that the cart page opens.

If something went wrong, the branch from step 1 has every row as it was. In Neon, open **Branches**, then the main branch, and look for **Restore**, with `backup-before-cleanup` as the source. If you are not sure, change nothing and ask Neon's support first. Delete the backup branch only after the judging is over.

## Keep the site awake

The free API on Render sleeps after 15 minutes without visitors, and the next visitor waits about a minute. A monitor that opens `/health` every 5 minutes keeps it awake.

1. Log in at https://uptimerobot.com.
2. Look for a monitor with the URL `https://twiggy-api-fv2i.onrender.com/health`. It must say **Up**, with an interval of **5 minutes**.
3. If there is none, choose **New monitor**, type **HTTP(s)**, paste that URL, set the interval to 5 minutes, and save. After a few minutes it must say **Up**.
4. Add a second monitor the same way for `https://twiggy-genie-lyart.vercel.app`. It does not keep anything awake, but it emails you when the web app is down.
5. Check that your email address is under **Alert contacts**, so that you hear about a problem.

Keep both monitors on until 31 January.

## Turn on two-factor login

Whoever logs in to Vercel or Render can change the live site and read the Gemini key. A code from your phone stops a stolen password.

1. Install an authenticator app on your phone, for example Google Authenticator or Microsoft Authenticator.
2. Log in at https://vercel.com. Open your account settings (click your picture at the top right), then **Authentication**, and turn on **Two-Factor Authentication**. Scan the QR code with the app and type the code it shows.
3. Save the recovery codes Vercel shows you. Write them on paper or keep them in a password manager, not in the project folder.
4. Do the same on GitHub: **Settings**, then **Password and authentication**, then **Enable two-factor authentication**.
5. Do the same on Render and Neon if their account settings offer it.

**Test:** log out of Vercel and log in again. It must ask for a code.

## If something goes wrong

| What you see                                                                            | What to do                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An eval run stops                                                                       | See [If a run stops early](#the-final-eval-runs-on-23-december).                                                                                                                                                          |
| https://twiggy-api-fv2i.onrender.com/health does not open, or UptimeRobot says **Down** | Wait two minutes and try again; Render restarts after every deploy. Then open https://dashboard.render.com, the service, and **Logs**. If the newest deploy broke it: **Events**, then **Rollback** on the deploy before. |
| The web app does not open                                                               | Open https://vercel.com, the project, **Deployments**. On the last deploy that worked, choose **Instant Rollback**.                                                                                                       |
| The web app says "Twiggy is not reachable right now"                                    | The API is down: see the row about `/health`. If `/health` works, check `API_URL` under **Settings → Environment Variables** in Vercel, then **Redeploy**.                                                                |
| The chat says "Genie has reached today's limit"                                         | The free Gemini requests of the day are used up. They come back at about 13:30 IST. Nothing is broken, and the cart, orders and MCP still work.                                                                           |
| The chat says "Genie is busy, try again in a minute"                                    | Gemini is overloaded. Wait a few minutes.                                                                                                                                                                                 |
| Log in fails with 503, or every page is slow                                            | Open the Neon console. The free database sleeps and wakes by itself; wait a minute. If the data is wrong after the clean-up, restore `backup-before-cleanup` as described there.                                          |
| The checks on GitHub turn red after your push                                           | Open the run and read the red step. To undo your last commit: `git revert HEAD`, then `git push`. Render keeps the old version until the checks are green.                                                                |
| A key or password went into a commit                                                    | Make it useless first. Gemini: delete the key in Google AI Studio, create a new one, and put it into Vercel and `.env`. Neon: reset the password in **Connect**, and put the new string into Render and `.env`.           |
| Status pages                                                                            | https://status.render.com, https://www.vercel-status.com and https://neonstatus.com show whether the problem is on their side.                                                                                            |

---

## 1. Check the live site like a judge

- **Why:** the judges use the live link without you. This is the most important check of all.
- **File:** `README.md`, under "Live links"

**Steps**

1. Open the web link in a private window on your computer, and then on your phone with mobile data.
2. Choose "Try it without an account". Send "Something spicy under ₹300 in 30 minutes" and then "yes".
3. Watch the order card until it says "Delivered". This takes a few minutes.
4. Reload the page in the middle. The chat and the card must still be there.
5. Add this line below the table of links, with the real date:

   ```md
   Last checked in a private window and on a phone: 23 Dec 2026.
   ```

**Test:** both devices can order without a login. If something fails, write down the exact message and fix that first.

**Commit:** `docs: note the last check of the live site`

## 2. Place ten orders of your own and write down what goes wrong

- **Why:** real failures are worth more than any test we invent. The judges ask about them.
- **File:** `evals/FAILURES.md`

**Steps**

1. Write ten wishes the way you would really type them, also in Hinglish. For example: "bhai kuch halka khilao, tabiyat theek nahi hai".
2. Send each one in a new chat on the live site. Ten wishes use about 55 of the 500 free requests of the day, so do this on 24 Dec, and only when no eval run is left to finish.
3. If a reply is wrong, add a section at the end of the list, before "Full runs". Use the same form as the others:

   ```md
   ## 4. A short name for the problem

   - **Request:** "what you typed"
   - **What happened:** what Genie did
   - **Cause:** not known yet
   - **Fix:** none yet
   ```

4. If all ten are good, write that instead, with the date.

**Test:** read it again. Could someone else repeat it with only this text?

**Commit:** `docs(evals): add what I found in ten orders of my own`

## 3. Order from another assistant on the live server

- **Why:** the MCP server is worth 20 points, and the judges connect to the live one.
- **Files:** `docs/MCP_CLIENT_SETUP.md`, `docs/images/`

The page already uses the live URL. On 22 Dec the token, `tools/list`, a search with MCP Inspector, and a whole order by plain MCP requests (add, preview, place, track) worked against it. Claude Desktop was not tried, and there is no screenshot of a live order yet.

**Steps**

1. If you have Claude Desktop, follow part 3 of the page and place one order through it.
2. Follow the page yourself, step by step, with MCP Inspector. Copy each command exactly as it is written.
3. Take a screenshot when the order is placed. Make sure that no token is visible in it.
4. Save it as `docs/images/mcp-live-order.png`, and show it at the end of the MCP Inspector part:

   ```md
   ![An order placed on the live server with MCP Inspector](images/mcp-live-order.png)
   ```

**Test:** you see 8 tools, and `track_order` shows your order.

**Commit:** `docs: show an order on the live server in the MCP guide`

## 4. Ideas that fit the time of day

- **Why:** "suggestions based on time of day" is on the bonus list.
- **Files:** new `apps/web/components/ideas.ts`, new `apps/web/test/ideas.test.ts`, `apps/web/components/chat.tsx`

**Steps**

1. Create `apps/web/components/ideas.ts`:

   ```ts
   /** Ideas for the empty chat that fit the time of day in India. */
   export function ideasFor(now: Date): string[] {
     const hour = (now.getUTCHours() + 5.5 + now.getUTCMinutes() / 60) % 24;
     if (hour >= 5 && hour < 11) return ['Idli for breakfast', 'Ek masala dosa khilao'];
     if (hour >= 11 && hour < 16) return ['A light lunch under ₹300', 'A veg thali'];
     if (hour >= 16 && hour < 19) return ['Pani puri for two', 'Something sweet with my tea'];
     if (hour >= 19 && hour < 23) return ['A light dinner for two', 'Something spicy under ₹400'];
     return ['A late snack in 30 minutes', 'Kuch meetha khilao'];
   }
   ```

2. Create `apps/web/test/ideas.test.ts`:

   ```ts
   import { expect, it } from 'vitest';
   import { ideasFor } from '../components/ideas';

   it.each([
     ['08:00', 'Idli for breakfast'],
     ['13:00', 'A light lunch under ₹300'],
     ['17:30', 'Pani puri for two'],
     ['20:00', 'A light dinner for two'],
     ['01:00', 'A late snack in 30 minutes'],
   ])('at %s suggests "%s"', (time, idea) => {
     expect(ideasFor(new Date(`2026-12-24T${time}:00+05:30`))).toContain(idea);
   });
   ```

3. In `apps/web/components/chat.tsx`, add below the import of `Composer`:

   ```ts
   import { ideasFor } from './ideas';
   ```

4. In the same file, delete the line `'A light dinner for two',` from `IDEAS`.
5. Find `const isNew = messages.length === 0;` and add above it:

   ```ts
   const [ideas, setIdeas] = useState(IDEAS);
   useEffect(() => setIdeas([...ideasFor(new Date()), ...IDEAS]), []);
   ```

6. Change `{IDEAS.map((idea) => (` to `{ideas.map((idea) => (`.

**Test:** the new test passes, and the empty chat starts with two ideas for this time of day.

**Commit:** `feat(web): suggest dishes that fit the time of day`

## 5. Speak instead of typing

- **Why:** "voice ordering" is on the bonus list. This is the first half of it: speech in.
- **Files:** new `apps/web/components/voice-button.tsx`, `apps/web/components/composer.tsx`

**Steps**

1. Create `apps/web/components/voice-button.tsx`:

   ```tsx
   'use client';

   import { useEffect, useState } from 'react';

   /** The parts of the browser's speech recognition that are used here. */
   interface Recognition {
     lang: string;
     onresult: ((event: { results: { transcript: string }[][] }) => void) | null;
     onend: (() => void) | null;
     start: () => void;
   }
   type SpeechWindow = Partial<
     Record<'SpeechRecognition' | 'webkitSpeechRecognition', new () => Recognition>
   >;

   function findRecognition() {
     const { SpeechRecognition, webkitSpeechRecognition } = window as unknown as SpeechWindow;
     return SpeechRecognition ?? webkitSpeechRecognition;
   }

   /** Writes what the user says into the message box. The user still presses Send. */
   export function VoiceButton({ onText }: { onText: (text: string) => void }) {
     const [supported, setSupported] = useState(false);
     const [listening, setListening] = useState(false);
     useEffect(() => setSupported(findRecognition() !== undefined), []);
     if (!supported) return null;

     function listen() {
       const Speech = findRecognition();
       if (!Speech) return;
       const recognition = new Speech();
       recognition.lang = 'en-IN';
       recognition.onresult = ({ results }) => onText(results[0]?.[0]?.transcript ?? '');
       recognition.onend = () => setListening(false);
       setListening(true);
       recognition.start();
     }
     return (
       <button type="button" className="button-quiet" disabled={listening} onClick={listen}>
         {listening ? 'Listening…' : 'Speak'}
       </button>
     );
   }
   ```

2. In `apps/web/components/composer.tsx`, add below the first import:

   ```ts
   import { VoiceButton } from './voice-button';
   ```

3. In the same file, find `{busy ? (` and add above it:

   ```tsx
   {
     !busy && <VoiceButton onText={(spoken) => setText(`${text} ${spoken}`.trim())} />;
   }
   ```

4. In the README, change "Bonus: voice ordering" in the feature status to "Partial: you can speak a message, Genie answers in text".

**Test:** open the chat in Chrome, press "Speak", allow the microphone and say "masala dosa please". The words must appear in the box, and nothing is sent until you press Send. The button is hidden in browsers without speech recognition, such as Firefox. Only the button was tried on 21 December, not a real microphone.

**Commit:** `feat(web): let users speak their message`

## 6. Show live tracking in the README

- **Why:** many judges look at the README first, and a moving picture shows the feature in five seconds.
- **Files:** new `docs/images/live-tracking.gif`, `README.md`

**Steps**

1. Install ScreenToGif from https://www.screentogif.com. It is free.
2. Place an order on the live site, and record only the order card and a bit of the chat around it.
3. Cut out the waiting time, so that the GIF is under 15 seconds and under 5 MB.
4. Save it as `docs/images/live-tracking.gif`.
5. Add it in the README under "Screenshot":

   ```md
   After a yes, the order card follows the delivery by itself:

   ![An order card moving from placed to delivered](docs/images/live-tracking.gif)
   ```

**Test:** open the README on GitHub. The GIF plays, and no email address or token is visible.

**Commit:** `docs: show live order tracking in the README`

## 7. A button to empty the cart

- **Why:** today a user has to ask Genie to empty the cart, which costs a message of the daily limit.
- **Files:** `apps/web/app/api/cart/route.ts`, `apps/web/components/cart-panel.tsx`, `apps/web/components/chat.tsx`, `apps/web/test/routes.test.ts`

**Steps**

1. In `apps/web/app/api/cart/route.ts`, add as the last line:

   ```ts
   export const DELETE = () => forward('/cart', { method: 'DELETE' });
   ```

2. In `apps/web/components/cart-panel.tsx`, add `onClear: () => void;` below `onForgetAllergens: () => void;`, and add `onClear` to the list in `CartPanel({ cart, profile, onForgetAllergens })`.
3. In the same file, add below `<PriceRows price={cart} />`:

   ```tsx
   <button type="button" className="text-sm font-semibold underline" onClick={onClear}>
     Empty the cart
   </button>
   ```

4. In `apps/web/components/chat.tsx`, add above `const logOut = async () => {`:

   ```ts
   const clearCart = async () => {
     await send('DELETE', '/api/cart').catch(() => undefined);
     await loadCart();
   };
   ```

5. In the same file, add `onClear={clearCart}` to `<CartPanel ... />`.
6. In `apps/web/test/routes.test.ts`, change `import { GET as cart }` to `import { DELETE as emptyCart, GET as cart }`, and add at the end of the file:

   ```ts
   it('empties the cart', async () => {
     await guest();
     const answer = (await (await emptyCart()).json()) as { cart: { items: unknown[] } };
     expect(answer.cart.items).toEqual([]);
   });
   ```

**Test:** add a dish through the chat and press "Empty the cart". The panel is empty. If you then say yes to the old preview, Genie must not order.

**Commit:** `feat(web): add a button to empty the cart`

## 8. Friendly words for the order status

- **Why:** the tool list still says "Status: PREPARING", which reads like code.
- **Files:** `apps/web/lib/tool-labels.ts`, `apps/web/test/tool-labels.test.ts`
- **Wait for:** the last final eval run

**Steps**

1. In `apps/web/test/tool-labels.test.ts`, change `'Status: PREPARING'` to `'Being cooked'`. Run `pnpm test`. This test now fails, which is right.
2. In `apps/web/lib/tool-labels.ts`, add below the first import:

   ```ts
   import { STAGES } from './live-order';
   ```

3. In the same file, replace the last two lines of the `switch`, from `default:` on, with:

   ```ts
   default: {
     const { status } = output as Order;
     return STAGES.find(([name]) => name === status)?.[1] ?? 'Cancelled';
   }
   ```

**Test:** the test passes again. In the chat, "Placed the order" now has "Order placed" below it.

**Commit:** `feat(web): show the order status in plain words`

## 9. Understand "haanji" as a yes

- **Why:** many people write it as one word. Today Genie asks a second time.
- **Files:** `apps/web/lib/order-gate.ts`, `apps/web/test/order-gate.test.ts`
- **Wait for:** the last final eval run

**Steps**

1. In `apps/web/test/order-gate.test.ts`, add below `'haan ji',`:

   ```ts
   'haanji',
   'jee haan',
   ```

2. In `apps/web/lib/order-gate.ts`, change `haan|haa|han|ji|` in `YES` to `haan|haa|han|haanji|jee|ji|`.
3. In the same file, change `haa han ji kar` in `HARMLESS` to `haa han haanji jee ji kar`.

Add only words that can never mean anything else. A wrong yes costs money, a missed yes costs one message.

**Test:** `pnpm test` passes, with two new cases.

**Commit:** `feat(web): accept "haanji" as a yes`

## 10. A picture when someone shares the link

- **Why:** a link in WhatsApp or LinkedIn looks empty today. With this it shows the app.
- **Files:** new `apps/web/app/opengraph-image.png`, `apps/web/app/layout.tsx`

**Steps**

1. Copy `docs/images/genie-chat.png` to `apps/web/app/opengraph-image.png`. Next.js finds it by its name.
2. In `apps/web/app/layout.tsx`, add below `export const metadata: Metadata = {`, with your real web URL:

   ```ts
   metadataBase: new URL('https://YOUR-WEB-URL.vercel.app'),
   openGraph: { title: 'Twiggy Genie', description: 'Order food by chatting with Genie.' },
   ```

**Test:** after the deploy, send the link to yourself in WhatsApp. The title and the picture appear.

**Commit:** `feat(web): show a preview when the link is shared`

## 11. A title for every page

- **Why:** all tabs except the profile are called "Twiggy Genie". Titles help people with many tabs, and people who use a screen reader.
- **Files:** `apps/web/app/login/page.tsx`, `apps/web/app/signup/page.tsx`, `apps/web/app/chat/page.tsx`

**Steps**

1. In `login/page.tsx`, add above `export default function`:

   ```ts
   export const metadata = { title: 'Log in · Twiggy Genie' };
   ```

2. Do the same in `signup/page.tsx` with `Sign up`.
3. Do the same in `chat/page.tsx` with `Chat`, above `export default async function`.

**Test:** open the three pages and read the browser tabs.

**Commit:** `feat(web): give every page its own title`

## 12. The final check and the submission

- **Why:** this is the last chance to find a gap before the judges do.
- **Files:** `README.md`, `docs/PROJECT_CONTEXT.md`

**Steps**

1. Repeat task 1.
2. Read the README from top to bottom, as if you had never seen the project. Follow the quick start in a new, empty folder.
3. Check that these are true today: the status line, the number of tests, the eval table, the feature status, the known limitations and your own notes in the AI usage log.
4. Read [WALKTHROUGH.md](WALKTHROUGH.md) aloud once. Say it in your own words.
5. Write the three lines for the form: what it does, how it is built, and what you would do next.
6. Update the status table in `docs/PROJECT_CONTEXT.md`.
7. Check that the UptimeRobot monitor is still on. The site must stay up until 31 January.

**Test:** every link in the README opens in a private window.

**Commit:** `docs: final check before the submission`
