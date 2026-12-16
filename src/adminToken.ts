import type { Env } from "./index";

// The admin token check, apart from src/mcp.ts (which imports the MCP app bundle): the @chat channel's routes
// (src/chatChannel.ts) use it too.
export const safeEqual = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
};

/** The admin MCP shares /mcp with the agents' OAuth MCP; its static bearer token tells them apart. */
export const isAdminMcp = (request: Request, env: Env) => {
  const auth = request.headers.get("authorization") ?? "";
  return (
    !!env.MCP_AUTH_TOKEN &&
    auth.startsWith("Bearer ") &&
    safeEqual(auth.slice(7).trim(), env.MCP_AUTH_TOKEN)
  );
};
