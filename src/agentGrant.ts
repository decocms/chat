import "server-only";
import * as z from "zod/mini";
import { EMAIL_RE } from "./auth";
import { UNAUTHENTICATED } from "../shared/schemas";

const text = z.string().check(z.minLength(1));
/** Serialized provider props are unknown even after bearer-token validation. */
export const AgentPropsSchema = z.object({
  email: z.string().check(z.regex(EMAIL_RE)),
  client: text,
  gid: z.optional(text),
  sandbox: z.optional(text),
  room: z.optional(text),
});
export type AgentProps = z.infer<typeof AgentPropsSchema>;

/** A CLI's agent grant (scope "rooms") on POST /api/rpc (the content API's reads, src/index.ts): the person's email,
 *  "sandbox" for a sandbox's login (props.room or props.sandbox: it reaches only its own room, never the person's
 *  rooms), or null (no such token, expired, a person token, or malformed props). */
export async function agentRpcEmail(
  provider: {
    unwrapToken<T>(
      token: string,
    ): Promise<{ grant: { scope: string[]; props: T } } | null>;
  },
  authorization: string | undefined,
): Promise<string | "sandbox" | null> {
  const token = /^Bearer (\S+)$/.exec(authorization ?? "")?.[1];
  if (!token) return null;
  const summary = await provider.unwrapToken<unknown>(token).catch(() => null);
  if (!summary || !summary.grant.scope.includes("rooms")) return null;
  const raw = summary.grant.props;
  if (!raw || typeof raw !== "object" || "person" in raw) return null;
  const props = AgentPropsSchema.safeParse(raw);
  if (!props.success) return null;
  if (props.data.room || props.data.sandbox) return "sandbox";
  return props.data.email.toLowerCase();
}

/** Reject malformed identity/scope before any MCP dispatch or database/session effects. */
export function withAgentGrant(
  raw: unknown,
  dispatch: (props: AgentProps) => Response | Promise<Response>,
): Response | Promise<Response> {
  // A person token (OAuth scope "person", src/connect.ts) acts as the person on /api and /ws, never as an agent here.
  if (raw && typeof raw === "object" && "person" in raw)
    return Response.json(
      { error: "person token: use /api, not /mcp" },
      {
        status: 403,
        headers: {
          "www-authenticate":
            'Bearer error="insufficient_scope", scope="rooms"',
        },
      },
    );
  const parsed = AgentPropsSchema.safeParse(raw);
  if (!parsed.success)
    return Response.json(UNAUTHENTICATED, {
      status: 401,
      headers: { "www-authenticate": 'Bearer error="invalid_token"' },
    });
  return dispatch(parsed.data);
}
