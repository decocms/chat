// "Aprovar sempre" (Viktor, Dec 2026): rules that approve a permission ask of your own agents in one room, by the
// tool's name and, optionally, by the host of the URLs in the tool's input. The Book applies them when the hook posts
// the ask (src/book.ts agentPost), so a matching ask is answered "allow" at once and never shows. Browser-safe: zod/mini
// only. The hook computes the hosts (claude-plugin/hooks/permission-target.cjs); this module never reads a tool input.
import * as z from "zod/mini";

/** A rule: `tool` is an exact tool name, or a prefix that ends in `*` (only an MCP prefix: `mcp__<server>__*` or
 *  longer). `host` (optional) is an exact hostname, or `*.` and a domain for its subdomains (not the domain itself). */
export const ApproveRuleSchema = z.object({
  tool: z.string(),
  host: z.optional(z.string()),
  /** How many asks it approved, and when it last did (shown next to the rule). */
  hits: z.optional(z.number()),
  last_at: z.optional(z.nullable(z.number())),
});
export type ApproveRule = z.infer<typeof ApproveRuleSchema>;

/** What the hook sends with a permission ask (the `post` tool's `permission`): the tool's name and the hostnames of
 *  every URL in its input. No URL: `hosts` is empty. */
export type PermissionTarget = { tool: string; hosts: string[] };

/** Rules per person and room. */
export const APPROVE_RULES_MAX = 50;
const TOOL_MAX = 200;
const HOSTS_MAX = 20;
const HOST_MAX = 253;

const TOOL = /^[A-Za-z0-9_.:-]+\*?$/;
/** At least `mcp__<server>__`: the server's name may hold single underscores (mcp__claude_ai_Gmail__). */
const MCP_PREFIX = /^mcp__[A-Za-z0-9][\w.-]*?__/;
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
/** No rule names these. Bash: a command can do anything, and it has no URL to narrow it (v1). A plan (ExitPlanMode)
 *  and a question (AskUserQuestion) are for the person to read, not permissions of a tool. */
const NEVER = new Set(["Bash", "ExitPlanMode", "AskUserQuestion"]);

const hostname = (value: string) =>
  value.trim().toLowerCase().replace(/\.$/, "");
const validHost = (host: string) =>
  host.length <= HOST_MAX &&
  host.split(".").every((label) => LABEL.test(label));

/** Why this rule is refused, or null when it is valid. `tool` and `host` must already be normalized (normalizeRule). */
export function ruleProblem(rule: {
  tool: string;
  host?: string;
}): string | null {
  const { tool, host } = rule;
  if (!tool || tool.length > TOOL_MAX || !TOOL.test(tool))
    return "invalid tool";
  if (tool.endsWith("*") && !MCP_PREFIX.test(tool.slice(0, -1)))
    return "a prefix rule must start with mcp__<server>__";
  if (NEVER.has(tool)) return `${tool} cannot be approved by a rule`;
  if (host === undefined) return null;
  const bare = host.startsWith("*.") ? host.slice(2) : host;
  if (!bare || !validHost(bare)) return "invalid host";
  if (host.startsWith("*.") && !bare.includes("."))
    return "a wildcard host needs a domain (*.example.com)";
  return null;
}

/** A rule from untrusted input (a room command): trimmed, the host lowercased and an empty host dropped. */
export function normalizeRule(input: {
  tool?: unknown;
  host?: unknown;
}):
  | { ok: true; rule: { tool: string; host?: string } }
  | { ok: false; error: string } {
  const tool = typeof input.tool === "string" ? input.tool.trim() : "";
  const raw = typeof input.host === "string" ? hostname(input.host) : "";
  const rule = raw ? { tool, host: raw } : { tool };
  const problem = ruleProblem(rule);
  return problem ? { ok: false, error: problem } : { ok: true, rule };
}

/** The `permission` of a post (from the hook), or undefined when it is missing or not that shape. */
export function permissionTarget(raw: unknown): PermissionTarget | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const { tool, hosts } = raw as { tool?: unknown; hosts?: unknown };
  if (typeof tool !== "string" || !tool.trim() || tool.length > TOOL_MAX)
    return undefined;
  if (hosts !== undefined && !Array.isArray(hosts)) return undefined;
  const list = (hosts ?? []) as unknown[];
  if (
    list.length > HOSTS_MAX ||
    list.some((h) => typeof h !== "string" || !h.trim() || h.length > HOST_MAX)
  )
    return undefined;
  return {
    tool: tool.trim(),
    hosts: [...new Set((list as string[]).map(hostname))],
  };
}

const toolMatches = (rule: string, tool: string) =>
  rule.endsWith("*") ? tool.startsWith(rule.slice(0, -1)) : rule === tool;

const hostMatches = (rule: string, host: string) =>
  rule.startsWith("*.") ? host.endsWith(rule.slice(1)) : rule === host;

/** The rule approves this ask: the tool matches and, for a rule with a host, the input has at least one URL and the
 *  host of each URL matches. An invalid rule never matches. */
export function ruleMatches(
  rule: { tool: string; host?: string },
  target: PermissionTarget,
): boolean {
  if (
    ruleProblem(rule) ||
    NEVER.has(target.tool) ||
    !toolMatches(rule.tool, target.tool)
  )
    return false;
  if (rule.host === undefined) return true;
  const host = rule.host;
  return (
    target.hosts.length > 0 &&
    target.hosts.every((h) => hostMatches(host, hostname(h)))
  );
}

/** The first rule that approves this ask, if any. */
export const matchingRule = <R extends { tool: string; host?: string }>(
  rules: readonly R[],
  target: PermissionTarget,
) => rules.find((rule) => ruleMatches(rule, target));

/** The rule that "Aprovar sempre" makes for this ask: its tool, and its host when every URL of the input has the same
 *  one. An MCP tool with no URL in its input (claude-in-chrome's find or computer act on the open tab) gets its whole
 *  server, `mcp__<server>__*`: a rule per tool asked again on the next tool of the same server (Viktor, Dec 2026).
 *  Null when no rule may approve it (Bash, URLs on two hosts, an invalid name). */
export function proposedRule(
  target: PermissionTarget,
): { tool: string; host?: string } | null {
  const hosts = [...new Set(target.hosts.map(hostname))];
  if (hosts.length > 1) return null;
  const server = hosts.length ? "" : (MCP_PREFIX.exec(target.tool)?.[0] ?? "");
  const tool =
    server && target.tool.length > server.length ? `${server}*` : target.tool;
  const made = normalizeRule({ tool, host: hosts[0] });
  return made.ok ? made.rule : null;
}

/** The MCP server of a prefix rule (`mcp__claude-in-chrome__*` → `claude-in-chrome`), or "" for any other rule. */
export const ruleServer = (rule: { tool: string }) =>
  rule.tool.endsWith("*")
    ? (/^mcp__(.+?)__\*$/.exec(rule.tool)?.[1] ?? "")
    : "";

/** Two rules are the same rule (the key of the Book's table). */
export const sameRule = (
  a: { tool: string; host?: string },
  b: { tool: string; host?: string },
) => a.tool === b.tool && (a.host ?? "") === (b.host ?? "");
