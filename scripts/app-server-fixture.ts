// A read-only MCP server on the loopback with some apps, for the browser suites: the local Worker reads it through its
// own connection API (`connect_mcp`). Its answers are made up.
export function startAppServer(
  apps: readonly { name: string; title: string }[],
) {
  const answers = (method: string, uri: string) => {
    if (method === "initialize")
      return {
        protocolVersion: "2025-03-26",
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: "Painéis", version: "1" },
      };
    if (method === "tools/list")
      return {
        tools: apps.map(({ name, title }) => ({
          name,
          title,
          inputSchema: { type: "object", properties: {} },
          annotations: { readOnlyHint: true },
          _meta: { ui: { resourceUri: `ui://apps/${name}` } },
        })),
      };
    if (method === "tools/call")
      return { content: [{ type: "text", text: "ok" }] };
    if (method !== "resources/read") return null;
    const title = apps.find(({ name }) => uri.endsWith(`/${name}`))?.title;
    return {
      contents: [
        {
          uri,
          mimeType: "text/html;profile=mcp-app",
          text: `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>${title}</title><body style="font:16px system-ui;padding:16px"><h1>${title}</h1><p>Um app de teste.</p></body></html>`,
        },
      ],
    };
  };
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      if (request.method !== "POST") return new Response(null, { status: 405 });
      const { id, method, params } = (await request.json()) as {
        id?: string | number;
        method: string;
        params?: { uri?: string };
      };
      if (id === undefined) return new Response(null, { status: 202 });
      const result = answers(method, params?.uri ?? "");
      return Response.json(
        result
          ? { jsonrpc: "2.0", id, result }
          : {
              jsonrpc: "2.0",
              id,
              error: { code: -32601, message: "no such method" },
            },
      );
    },
  });
  // It ends with the suite.
  server.unref();
  return `http://127.0.0.1:${server.port}/mcp`;
}
