import type { RequestHandler } from 'express';
import { toolsByName } from '../mcp/tools.js';

const MAX_PATH = 200;

/** Only the names of our own tools, never anything else a caller wrote. */
function toolName(body: unknown): string | undefined {
  const { method, params } = (body ?? {}) as { method?: unknown; params?: { name?: unknown } };
  const name = method === 'tools/call' ? params?.name : undefined;
  return typeof name === 'string' && toolsByName.has(name) ? name : undefined;
}

/**
 * One line of JSON for every request. It holds no headers, no body, no query and no address,
 * so tokens, passwords and what people search for can never end up in the log.
 */
export function requestLog(write: (line: string) => void): RequestHandler {
  return (req, res, next) => {
    const start = performance.now();
    const path = req.path.slice(0, MAX_PATH);
    res.on('close', () => {
      // The keep-alive check calls this all day.
      if (path === '/health') return;
      const line = {
        method: req.method,
        path,
        status: res.statusCode,
        ms: Math.round(performance.now() - start),
        tool: toolName(req.body),
        error: res.locals.errorCode as string | undefined,
        aborted: res.writableFinished ? undefined : true,
      };
      write(JSON.stringify(line));
    });
    next();
  };
}
