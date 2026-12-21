import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { CallToolResult, Tool as McpTool } from '@modelcontextprotocol/sdk/types.js';
import { jsonSchema, tool, type ToolSet } from 'ai';
import type { PendingOrder } from './order-gate';
import type { ToolError } from './types';

const TIMEOUT_MS = 20_000;

/** Connects to the same public MCP server that every other assistant uses. */
export async function connectMcp(apiUrl: string, token: string): Promise<Client> {
  const client = new Client({ name: 'genie', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('/mcp', apiUrl), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
    { timeout: TIMEOUT_MS },
  );
  return client;
}

function readResult({ isError, content, structuredContent }: CallToolResult): unknown {
  if (!isError) return structuredContent;
  const [first] = content;
  try {
    if (first?.type === 'text') return JSON.parse(first.text) as ToolError;
  } catch {
    // Not our own error form. Report it below.
  }
  return failed('The tool failed.');
}

function failed(message: string): ToolError {
  return { error: { code: 'TOOL_FAILED', message } };
}

/** Details a language model does not need. The restaurant's own text never reaches it at all. */
const HIDDEN = new Set([
  'untrusted_text',
  'lat',
  'lng',
  'price_band',
  'can_order',
  'jain_friendly',
  'expires_at',
  'placed_at',
  'simulated_arrival_at',
  'allergens_checked',
]);

/** Removes hidden, empty and false fields. This cuts the tokens of a search by about two thirds. */
export function forModel(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(forModel);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, field]) => {
      const empty =
        field === null || field === false || (Array.isArray(field) && field.length === 0);
      return HIDDEN.has(key) || (empty && key !== 'items') ? [] : [[key, forModel(field)]];
    }),
  );
}

/**
 * Turns the MCP tools into tools for the language model.
 * place_order is there only if the user just said yes, and its arguments come from us.
 */
export function genieTools(
  client: Client,
  definitions: McpTool[],
  confirmed: PendingOrder | null,
): ToolSet {
  // One after the other: a model may ask for "remove, add, preview" in a single step.
  let queue: Promise<unknown> = Promise.resolve();

  async function run(name: string, args: unknown, signal: AbortSignal | undefined) {
    signal?.throwIfAborted();
    try {
      const result = await client.callTool(
        { name, arguments: args as Record<string, unknown> },
        undefined,
        { signal, timeout: TIMEOUT_MS },
      );
      return readResult(result as CallToolResult);
    } catch {
      signal?.throwIfAborted();
      return failed('Twiggy did not answer. Tell the user, and offer to try again.');
    }
  }

  return Object.fromEntries(
    definitions
      .filter(({ name }) => name !== 'place_order' || confirmed !== null)
      .map(({ name, description, inputSchema }) => [
        name,
        tool({
          description,
          inputSchema: jsonSchema<Record<string, unknown>>(inputSchema),
          execute: (args, { abortSignal }) => {
            const input =
              name === 'place_order' && confirmed
                ? {
                    confirmation_id: confirmed.confirmationId,
                    acknowledge_high_value: confirmed.askedTwice,
                  }
                : args;
            const result = queue.then(() => run(name, input, abortSignal));
            queue = result.catch(() => undefined);
            return result;
          },
          toModelOutput: ({ output }) => ({ type: 'json', value: forModel(output) as never }),
        }),
      ]),
  );
}
