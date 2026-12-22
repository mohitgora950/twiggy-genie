# Connect an MCP client

This page connects MCP Inspector, Claude Desktop or any other MCP client to Twiggy, so you can order food from it.

|               |                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------- |
| **Endpoint**  | `https://twiggy-api-fv2i.onrender.com/mcp`, or `http://localhost:4000/mcp` on your computer |
| **Transport** | Streamable HTTP, without sessions                                                           |
| **Access**    | `Authorization: Bearer <token>` on every request                                            |
| **Tools**     | 8, listed in the [README](../README.md#mcp-tools)                                           |

The commands use the live server. It runs on a free plan and sleeps when nobody uses it, so the first request can take up to a minute. To use your own computer instead, start the API as described in the [quick start](../README.md#quick-start) and write `http://localhost:4000` in place of the live address.

## 1. Get a token

This creates a new test user and prints a token that lasts 24 hours.

Git Bash, macOS or Linux:

```bash
curl -s -X POST https://twiggy-api-fv2i.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Windows PowerShell:

```powershell
$profileJson = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
(Invoke-RestMethod -Method Post https://twiggy-api-fv2i.onrender.com/api/eval/token -ContentType application/json -Body $profileJson).token
```

The commands below are for Git Bash, macOS or Linux. Save the token there first:

```bash
TOKEN=YOUR_TOKEN
```

To order as your own user instead, log in with `POST /api/auth/login`. That token also works here and lasts 7 days.

A token gives full access to its user's cart and orders, so do not share it.

## 2. MCP Inspector

### In the browser

```bash
npx @modelcontextprotocol/inspector --transport http \
  --server-url https://twiggy-api-fv2i.onrender.com/mcp \
  --header "Authorization: Bearer $TOKEN"
```

1. Open the link that the command prints.
2. Connect with the switch on the server card.
3. Open **Tools**. You should see 8 tools.
4. Run `search_restaurants`, for example with `query` set to `dosa`. Each restaurant in the result has `top_matches`; copy the `id` of one dish, such as `D2118` (Masala Dosa in Bengaluru).
5. Run `add_to_cart` with that id as `dish_id`.
6. Run `preview_order` and copy the `confirmation_id`.
7. Run `place_order` with that id within 5 minutes. Using the same id twice gives `CONFIRMATION_USED`, and a made-up one `CONFIRMATION_INVALID`.
8. Run `track_order` to watch the order move.

![MCP Inspector showing the 8 tools and a placed order](images/mcp-inspector-order.png)

### In the terminal

List the tools:

```bash
npx @modelcontextprotocol/inspector --cli https://twiggy-api-fv2i.onrender.com/mcp \
  --transport http --header "Authorization: Bearer $TOKEN" \
  --method tools/list
```

Call one:

```bash
npx @modelcontextprotocol/inspector --cli https://twiggy-api-fv2i.onrender.com/mcp \
  --transport http --header "Authorization: Bearer $TOKEN" \
  --method tools/call --tool-name search_restaurants --tool-arg query=dosa
```

## 3. Claude Desktop

Claude Desktop starts local programs, so [mcp-remote](https://www.npmjs.com/package/mcp-remote) passes its messages to our server. You need Node.js installed.

1. In Claude Desktop, open **Settings → Developer → Edit Config**. This opens the folder with `claude_desktop_config.json`.
2. Add this to the file, with your token in place of `YOUR_TOKEN`:

   ```json
   {
     "mcpServers": {
       "twiggy": {
         "command": "npx",
         "args": [
           "-y",
           "mcp-remote",
           "https://twiggy-api-fv2i.onrender.com/mcp",
           "--header",
           "Authorization:${AUTH_HEADER}"
         ],
         "env": { "AUTH_HEADER": "Bearer YOUR_TOKEN" }
       }
     }
   }
   ```

3. Quit Claude Desktop completely and open it again.
4. Ask: "Find me something spicy under ₹300 that arrives in 30 minutes."

Keep `Authorization:${AUTH_HEADER}` exactly as shown, without a space after the colon. Claude Desktop on Windows can split arguments that contain spaces, which is why the token goes in `env`.

## 4. Any other client

Use the endpoint and the header from the top of this page. To check the connection without a client:

```bash
curl -s -X POST https://twiggy-api-fv2i.onrender.com/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Problems

| What you see                              | What to do                                                                                                 |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 401 `UNAUTHORIZED`                        | The token is missing, wrong or expired. Get a new one.                                                     |
| 405 `METHOD_NOT_ALLOWED`                  | The server accepts only POST. Clients that try GET first carry on by themselves.                           |
| `CONFIRMATION_EXPIRED` or `CART_CHANGED`  | Run `preview_order` again and use the new id.                                                              |
| `HIGH_VALUE_NEEDS_USER_CONFIRMATION`      | The total is above ₹2,000. Confirm the amount, then send `acknowledge_high_value: true`.                   |
| `CANCEL_TOO_LATE`                         | The kitchen has started. Orders run 10 times faster than real time, so you often have only about a minute. |
| The client asks for protocol `2026-07-28` | Let it negotiate. We support versions up to `2025-11-25`; the Inspector does this by default.              |
