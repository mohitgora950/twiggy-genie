import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { createTestApp } from './app.js';

/** Serves the app on a free port, so tests can use the official MCP client. */
export async function serve(app: ReturnType<typeof createTestApp>) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export async function connectMcp(url: string, token: string) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  // After this the client checks every result against the tool's output schema.
  const { tools } = await client.listTools();

  async function call(name: string, args: Record<string, unknown> = {}) {
    return (await client.callTool({ name, arguments: args })) as CallToolResult;
  }
  return {
    client,
    tools,
    call,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests check the shape themselves
    async ok(name: string, args: Record<string, unknown> = {}): Promise<any> {
      const result = await call(name, args);
      if (result.isError) throw new Error(`${name} failed: ${JSON.stringify(result.content)}`);
      return result.structuredContent;
    },
    async error(name: string, args: Record<string, unknown> = {}) {
      const result = await call(name, args);
      if (!result.isError) throw new Error(`${name} succeeded, but should have failed`);
      const [content] = result.content;
      if (content?.type !== 'text') throw new Error('The error is not text');
      const body: { error: { code: string; message: string } } = JSON.parse(content.text);
      return body.error;
    },
  };
}
