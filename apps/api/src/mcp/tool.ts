import type { CallToolResult, Tool, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { ZodError, type z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { Database } from '../db/client.js';
import { toAppError } from '../http/errors.js';
import type { User } from '../repositories/users.js';
import type { Simulator } from '../services/simulator.js';

export interface ToolContext {
  db: Database;
  simulator: Simulator;
  user: User;
}

interface ToolSpec<Input extends z.ZodTypeAny, Output extends z.ZodTypeAny> {
  name: string;
  title: string;
  description: string;
  annotations: ToolAnnotations;
  input: Input;
  output: Output;
  run(context: ToolContext, input: z.output<Input>): Promise<z.input<Output>>;
  /** One line for people and for clients that ignore structured content. */
  summarise(result: z.output<Output>): string;
}

export interface McpTool {
  definition: Tool;
  call(context: ToolContext, args: unknown): Promise<CallToolResult>;
}

/**
 * Rewrites `type: ["string", "null"]` as `anyOf`. Both are valid, but some model
 * providers, Gemini among them, accept only one type per schema.
 */
function splitTypeLists(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(splitTypeLists);
  if (typeof node !== 'object' || node === null) return node;
  const entries = Object.entries(node).map(([key, value]) =>
    key === 'type' && Array.isArray(value)
      ? ['anyOf', value.map((type: unknown) => ({ type }))]
      : [key, splitTypeLists(value)],
  );
  return Object.fromEntries(entries);
}

function objectSchema(schema: z.ZodTypeAny): Tool['inputSchema'] {
  return splitTypeLists(zodToJsonSchema(schema, { $refStrategy: 'none' })) as Tool['inputSchema'];
}

/**
 * Language models often send null for "not given", and camelCase for our snake_case.
 * Both are clear enough to accept. Everything else is left for the schema to judge.
 */
function tidyArguments(args: unknown): unknown {
  if (args === undefined) return {};
  if (typeof args !== 'object' || args === null || Array.isArray(args)) return args;
  return Object.fromEntries(
    Object.entries(args)
      .filter(([, value]) => value !== null)
      .map(([key, value]) => [key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), value]),
  );
}

function errorResult(error: unknown, fields: string[]): CallToolResult {
  const { code, message } = toAppError(error);
  const unknownField =
    error instanceof ZodError && error.issues.some((issue) => issue.code === 'unrecognized_keys');
  const hint = unknownField ? `. Allowed fields: ${fields.join(', ') || 'none'}` : '';
  const text = JSON.stringify({ error: { code, message: message + hint } });
  return { isError: true, content: [{ type: 'text', text }] };
}

export function defineTool<Input extends z.ZodTypeAny, Output extends z.ZodTypeAny>(
  spec: ToolSpec<Input, Output>,
): McpTool {
  const inputSchema = objectSchema(spec.input);
  const fields = Object.keys(inputSchema.properties ?? {});
  return {
    definition: {
      name: spec.name,
      title: spec.title,
      description: spec.description,
      annotations: spec.annotations,
      inputSchema,
      outputSchema: objectSchema(spec.output) as Tool['outputSchema'],
    },
    async call(context, args) {
      try {
        const input: z.output<Input> = spec.input.parse(tidyArguments(args));
        const result: z.output<Output> = await spec
          .run(context, input)
          .then((output) => spec.output.parse(output));
        // Some clients show the model only the text, so it carries the full result too.
        const text = `${spec.summarise(result)}\n\n${JSON.stringify(result)}`;
        return { structuredContent: result, content: [{ type: 'text', text }] };
      } catch (error) {
        return errorResult(error, fields);
      }
    },
  };
}
