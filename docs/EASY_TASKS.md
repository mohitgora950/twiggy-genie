# Easy tasks for 23 to 27 December

Twelve small, real improvements, the most useful first. Nothing here is needed for the project to work. Tasks 4, 5 and 7 to 11 were tried out once on 21 December, with tests and a build, and then removed again, so the steps are known to work.

| Day    | Tasks                                  |
| ------ | -------------------------------------- |
| 23 Dec | 1, 2 and 3, on the live site           |
| 24 Dec | 4 and 5                                |
| 25 Dec | 6 and 7                                |
| 26 Dec | 8, 9, 10 and 11                        |
| 27 Dec | 12, the final check and the submission |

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
2. Send each one in a new chat on the live site. Ten wishes use about 55 of the 500 free requests of the day, so first finish the evals of that day.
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

**Steps**

1. Replace every `http://localhost:4000` in `docs/MCP_CLIENT_SETUP.md` with your live API URL. Keep one sentence that says: "On your own computer, use `http://localhost:4000` instead."
2. Follow the page yourself, step by step, with MCP Inspector. Copy each command exactly as it is written.
3. Take a screenshot when the order is placed. Make sure that no token is visible in it.
4. Save it as `docs/images/mcp-live-order.png`, and show it at the end of the MCP Inspector part:

   ```md
   ![An order placed on the live server with MCP Inspector](images/mcp-live-order.png)
   ```

**Test:** you see 8 tools, and `track_order` shows your order.

**Commit:** `docs: use the live server in the MCP guide`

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
