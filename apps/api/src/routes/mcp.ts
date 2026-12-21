import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Router, type Request, type RequestHandler } from 'express';
import type { Database } from '../db/client.js';
import { AppError } from '../errors.js';
import { getAuth, requireAuth } from '../http/auth.js';
import { logError } from '../http/errors.js';
import { createMcpServer } from '../mcp/server.js';
import type { Simulator } from '../services/simulator.js';

const ACCEPT = 'application/json, text/event-stream';

/** Browser clients need this. It is safe because access depends on a token, not a cookie. */
const allowBrowsers: RequestHandler = (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Expose-Headers', 'WWW-Authenticate, MCP-Protocol-Version');
  if (req.method !== 'OPTIONS') {
    next();
    return;
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, Last-Event-ID',
  );
  res.status(204).end();
};

/** We always answer with JSON, so a simple client that sends a narrower Accept is fine too. */
function acceptAnyClient(req: Request): void {
  req.headers.accept = ACCEPT;
  const kept = req.rawHeaders.flatMap((value, i, all) => {
    const name = i % 2 === 0 ? value : (all[i - 1] ?? '');
    return name.toLowerCase() === 'accept' ? [] : [value];
  });
  req.rawHeaders = [...kept, 'Accept', ACCEPT];
}

/** Streamable HTTP without sessions: every request carries its token and stands alone. */
export function mcpRoutes(db: Database, simulator: Simulator): Router {
  const router = Router();
  router.use(allowBrowsers, requireAuth(db));

  router.post('/', async (req, res) => {
    acceptAnyClient(req);
    const server = createMcpServer({ db, simulator, user: getAuth(res).user });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on('close', () => void server.close().catch(logError));
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  router.all('/', (_req, res) => {
    res.setHeader('Allow', 'POST');
    throw new AppError(405, 'METHOD_NOT_ALLOWED', 'Send MCP messages to this URL with POST');
  });

  return router;
}
