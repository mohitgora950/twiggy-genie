# Deploy Twiggy Genie

These steps put the API and MCP server on Render and the web app on Vercel. Both are free, and both run in Singapore, next to the database.

Do them in this order, because each step needs something from the one before.

## Before you start

You need:

- The GitHub account that owns this repository
- Your `.env` file, open in the editor. You will copy two values from it: `DATABASE_URL` and `GOOGLE_GENERATIVE_AI_API_KEY`.

Paste these values only into Render and Vercel. Never put them in a chat, a screenshot or a file that goes to GitHub.

## 1. API and MCP server on Render

1. Sign up at https://dashboard.render.com with **GitHub**.
2. Choose **New**, then **Blueprint**.
3. Connect GitHub if Render asks, and pick the `twiggy-genie` repository. Render finds the settings in `render.yaml`.
4. Give the Blueprint any name, for example `twiggy`.
5. Render asks for `DATABASE_URL`. Paste the value from `.env`, without quotes or spaces around it.
6. Check that the plan is **Free**, then start the deploy.
7. Wait until the service `twiggy-api` shows **Live**. Then copy its address from the top of the page. It looks like `https://twiggy-api-xxxx.onrender.com`. This is your **API URL**.
8. Open `<API URL>/health` in the browser. You should see `{"status":"ok","version":"..."}`.

Every deploy also runs `pnpm seed` on the database. It creates missing tables and reloads the restaurants and dishes. Users, carts and orders stay.

### If Render asks for a card

Do not enter one. Leave the Blueprint, choose **New**, then **Web Service**, pick the same repository and fill in:

| Field             | Value                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------- |
| Name              | `twiggy-api`                                                                                  |
| Language          | Node                                                                                          |
| Branch            | `main`                                                                                        |
| Region            | Singapore. It cannot be changed later.                                                        |
| Root Directory    | Leave it empty                                                                                |
| Build Command     | `pnpm install --frozen-lockfile --prod=false && pnpm --filter @twiggy/api build && pnpm seed` |
| Start Command     | `node apps/api/dist/server.js`                                                                |
| Instance Type     | Free                                                                                          |
| Variables         | `DATABASE_URL` with the value from `.env`, and `BEHIND_PROXY` with the value `true`           |
| Health Check Path | `/health` (under Advanced)                                                                    |
| Auto-Deploy       | After CI checks pass (under Advanced)                                                         |

## 2. Web app on Vercel

1. Sign up at https://vercel.com/signup with **GitHub**, on the **Hobby** plan.
2. Choose **Add New**, then **Project**, and import `twiggy-genie`.
3. Set **Root Directory** to `apps/web`. The framework should then say **Next.js**. Leave the build settings as they are.
4. Add two environment variables:

   | Name                           | Value                                            |
   | ------------------------------ | ------------------------------------------------ |
   | `API_URL`                      | Your API URL from step 1, without `/` at the end |
   | `GOOGLE_GENERATIVE_AI_API_KEY` | The value from `.env`                            |

5. Choose **Deploy**, and wait until it is done.
6. Copy the address of the project, such as `https://twiggy-genie.vercel.app`. This is your **web URL**. Use the short address, not the long one with random letters, because Vercel may ask visitors of the long one to log in.

## 3. Keep the API awake

A free Render service goes to sleep after 15 minutes without visitors, and the next visitor waits about a minute. A free monitor prevents this.

1. Sign up at https://uptimerobot.com on the **Free** plan.
2. Create a new monitor of the type **HTTP(s)**.
3. Set the URL to `<API URL>/health` and the interval to **5 minutes**.
4. Save it. After a few minutes it should say **Up**.

Keep it running until the judging is over. Render gives 750 free hours a month, which is enough for one service all day, so do not add a second free service to the same Render account.

## 4. Check that everything works

**In the browser**, open the web URL in a private window:

1. Choose **Try it without an account**.
2. Send "Something spicy under ₹300 in 30 minutes". Genie should show a dish and the full price.
3. Send "yes". Genie should say that the order is placed.

This uses about five of the 500 free Gemini requests of the day.

**The MCP server**, in PowerShell. Put your API URL in the first line:

```powershell
$api = "https://twiggy-api-xxxx.onrender.com"
$body = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
$token = (Invoke-RestMethod -Method Post "$api/api/eval/token" -ContentType application/json -Body $body).token
npx @modelcontextprotocol/inspector --cli "$api/mcp" --transport http --header "Authorization: Bearer $token" --method tools/list
```

You should see 8 tools, from `search_restaurants` to `cancel_order`.

## 5. After the first deploy

1. Put the web URL, the API URL and the MCP endpoint (`<API URL>/mcp`) into the table at the top of the [README](README.md#live-links).
2. In the Neon console, create a branch named `dev` from the main branch, and put its connection string into your local `.env`. From then on, local tests no longer touch the live data. Render keeps the main branch.

A push to `main` updates both sites. Render waits until the GitHub checks pass. Vercel does not wait.

## If something goes wrong

| What you see                                         | What to do                                                                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Render build ends with `DATABASE_URL is missing`     | Add `DATABASE_URL` under **Environment**, then deploy again                                                         |
| Render build ends with a database error              | Copy `DATABASE_URL` from `.env` again. It must be complete and end with `sslmode=verify-full` or `sslmode=require`. |
| Vercel says "No Next.js version detected"            | Set **Root Directory** to `apps/web` in the project settings, then deploy again                                     |
| The web app says "Twiggy is not reachable right now" | Open `<API URL>/health`. If it works, check `API_URL` in Vercel. After a change there, choose **Redeploy**.         |
| The chat says "Something went wrong on our side"     | Check `GOOGLE_GENERATIVE_AI_API_KEY` in Vercel, then choose **Redeploy**                                            |
| The chat says "Genie has reached today's limit"      | The free Gemini requests are used up. They come back at about 13:30 Indian time.                                    |
| `TOO_MANY_REQUESTS`                                  | Wait one minute. The limits are in [ARCHITECTURE.md](ARCHITECTURE.md#hosting).                                      |
| A new version is broken                              | Render: **Events**, then **Rollback** on an older deploy. Vercel: **Deployments**, then **Instant Rollback**.       |
