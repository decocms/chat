// Subscription usage of a machine (Dec 2026): how much of the plan's 5-hour and weekly windows the Claude Code and
// Codex accounts on that computer used. The runner reads it locally and sends it in its report (src/desiredState.ts);
// the server keeps it per machine (machines.usage) and the agents list shows it under each agent. It is account-level:
// every agent of the same account on that computer shows the same numbers. Only percents and times go up, and the
// account they belong to (its email, plan and org: never a token, see cli/usageAccount.ts).

/** One window: percent used (0-100) and its reset (epoch seconds, 0 = unknown). */
export type UsageWindow = { pct: number; resets_at: number };
/** The account a client is logged in with on that computer: its email, and its plan ("Max 5x", "Pro") and org when
 *  known. Read from the client's own files (cli/usageAccount.ts). */
export type UsageAccount = { email: string; plan?: string; org?: string };
/** One account's usage, read at `at` (epoch ms). `plan` is Codex's plan_type ("plus", "pro"), when it says. An entry
 *  can have only `account` (the client is logged in, but no usage was read yet). */
export type UsageEntry = {
  five_hour?: UsageWindow;
  seven_day?: UsageWindow;
  at: number;
  plan?: string;
  account?: UsageAccount;
};
export type SubscriptionUsage = { claude?: UsageEntry; codex?: UsageEntry };
export const USAGE_CLIENTS = ["claude", "codex"] as const;
const WINDOWS = ["five_hour", "seven_day"] as const;

const finite = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x);
const window = (pct: unknown, resets: unknown): UsageWindow | undefined =>
  finite(pct)
    ? {
        pct: Math.max(0, Math.min(100, Math.round(pct))),
        resets_at: finite(resets) && resets > 0 ? Math.round(resets) : 0,
      }
    : undefined;

const EMAIL = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}$/;
const PLAN = /^[\w -]{1,24}$/;
/** Plain text of at most `max` characters: no control characters, trimmed. */
const label = (x: unknown, max: number) => {
  if (typeof x !== "string") return;
  const t = x.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return t && t.length <= max ? t : undefined;
};
/** An account as the server takes it: a valid email, else nothing; a plan and org only when they look sane. */
export function parseUsageAccount(raw: unknown): UsageAccount | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const o = raw as Record<string, unknown>;
  const email = label(o.email, 254);
  if (!email || !EMAIL.test(email)) return;
  const out: UsageAccount = { email };
  const plan = label(o.plan, 24);
  if (plan && PLAN.test(plan)) out.plan = plan;
  const org = label(o.org, 80);
  if (org) out.org = org;
  return out;
}

/** An entry as the server takes it (from a report or the machines row): anything odd is dropped. */
export function parseUsageEntry(raw: unknown): UsageEntry | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const o = raw as Record<string, unknown>;
  if (!finite(o.at) || o.at <= 0) return;
  const out: UsageEntry = { at: Math.round(o.at) };
  for (const k of WINDOWS) {
    const w = o[k] as Record<string, unknown> | null | undefined;
    const v =
      w && typeof w === "object" ? window(w.pct, w.resets_at) : undefined;
    if (v) out[k] = v;
  }
  const account = parseUsageAccount(o.account);
  if (!out.five_hour && !out.seven_day && !account) return;
  if (typeof o.plan === "string" && /^[\w-]{1,24}$/.test(o.plan))
    out.plan = o.plan;
  if (account) out.account = account;
  return out;
}
/** The usage as the server takes it. undefined = none sent (an older runner, or nothing known). */
export function parseUsage(raw: unknown): SubscriptionUsage | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const out: SubscriptionUsage = {};
  for (const c of USAGE_CLIENTS) {
    const e = parseUsageEntry((raw as Record<string, unknown>)[c]);
    if (e) out[c] = e;
  }
  return out.claude || out.codex ? out : undefined;
}

/** Claude Code's statusLine input: `rate_limits.{five_hour,seven_day}.{used_percentage,resets_at}` (Claude.ai plans
 *  only; absent before the first answer of a session or on an API key). */
export function claudeUsageFromStatus(
  input: unknown,
  now = Date.now(),
): UsageEntry | undefined {
  const r = (input as { rate_limits?: Record<string, unknown> } | null)
    ?.rate_limits;
  if (!r || typeof r !== "object") return;
  const out: UsageEntry = { at: now };
  for (const k of WINDOWS) {
    const l = r[k] as Record<string, unknown> | undefined;
    const v = l ? window(l.used_percentage, Number(l.resets_at)) : undefined;
    if (v) out[k] = v;
  }
  return out.five_hour || out.seven_day ? out : undefined;
}

/** The window a Codex limit is, by its length: 300 min = 5 hours, 10080 min = a week. Not by primary/secondary: a
 *  plan with only the weekly limit sends it as primary. */
const codexWindow = (minutes: unknown) =>
  minutes === 300 ? "five_hour" : minutes === 10080 ? "seven_day" : undefined;

/** The limits of the newest `token_count` event in the text of a Codex rollout (~/.codex/sessions/**\/*.jsonl), read
 *  from its end. `at` is that event's time. An older Codex sent `resets_in_seconds`, not `resets_at`. */
export function codexUsageFromRollout(text: string): UsageEntry | undefined {
  const lines = text.split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line.includes('"token_count"') || !line.includes('"rate_limits"'))
      continue;
    let j: { timestamp?: unknown; payload?: { rate_limits?: unknown } };
    try {
      j = JSON.parse(line);
    } catch {
      continue;
    }
    const rl = j.payload?.rate_limits as Record<string, unknown> | undefined;
    if (!rl || typeof rl !== "object") continue;
    const t = Date.parse(String(j.timestamp ?? ""));
    const at = Number.isFinite(t) ? t : 0;
    const out: UsageEntry = { at };
    for (const slot of ["primary", "secondary"]) {
      const l = rl[slot] as Record<string, unknown> | null | undefined;
      const k =
        l && typeof l === "object" ? codexWindow(l.window_minutes) : undefined;
      if (!l || !k) continue;
      const resets = finite(l.resets_at)
        ? l.resets_at
        : finite(l.resets_in_seconds) && at
          ? at / 1000 + l.resets_in_seconds
          : 0;
      const v = window(l.used_percent, resets);
      if (v) out[k] = v;
    }
    if (typeof rl.plan_type === "string" && /^[\w-]{1,24}$/.test(rl.plan_type))
      out.plan = rl.plan_type;
    if (out.five_hour || out.seven_day) return out;
  }
}

/** The usage an agent of this kind shows: its client's account on its machine. */
export const usageFor = (
  usage: SubscriptionUsage | undefined,
  kind: string,
): UsageEntry | undefined =>
  kind === "claude"
    ? usage?.claude
    : kind === "codex"
      ? usage?.codex
      : undefined;

/** An agent's usage from its machine's row (machines.usage, JSON): its client's entry. */
export const machineUsage = (raw: string | null, kind: string) => {
  try {
    return usageFor(parseUsage(raw ? JSON.parse(raw) : null), kind);
  } catch {
    return undefined;
  }
};

/** Claude Code's plan, short, from its `oauthAccount` in ~/.claude.json: the org's type first (claude_max, claude_pro,
 *  claude_team, claude_enterprise), else the user's rate limit tier (default_claude_max_5x); "Max" gets its 5x or 20x
 *  from that tier. Undefined when neither says it plainly. */
export function claudePlan(o: Record<string, unknown>): string | undefined {
  const str = (x: unknown) => (typeof x === "string" ? x.toLowerCase() : "");
  const type = str(o.organizationType);
  const tier = str(o.userRateLimitTier);
  const mult = tier.match(/max_(\d+)x/)?.[1];
  const max = mult ? `Max ${mult}x` : "Max";
  if (type === "claude_max") return max;
  if (type === "claude_pro") return "Pro";
  if (type === "claude_team") return "Team";
  if (type === "claude_enterprise") return "Enterprise";
  if (str(o.seatTier).startsWith("team")) return "Team";
  if (str(o.seatTier).startsWith("enterprise")) return "Enterprise";
  if (/claude_max/.test(tier)) return max;
  if (/claude_pro/.test(tier)) return "Pro";
}
/** The account in Claude Code's config (~/.claude.json, parsed): `oauthAccount.emailAddress`, its plan and org. */
export function claudeAccountFromConfig(
  config: unknown,
): UsageAccount | undefined {
  const o = (config as { oauthAccount?: unknown } | null)?.oauthAccount;
  if (!o || typeof o !== "object" || Array.isArray(o)) return;
  const a = o as Record<string, unknown>;
  return parseUsageAccount({
    email: a.emailAddress,
    plan: claudePlan(a),
    org: a.organizationName,
  });
}
/** The account in Codex's login (~/.codex/auth.json, parsed): the payload of `tokens.id_token` (a JWT, base64url; its
 *  signature is not checked, it is only a label). Its `email`, and the plan under `https://api.openai.com/auth`
 *  (`chatgpt_plan_type`: "pro" → "Pro"). Nothing of the token leaves: only these two. */
export function codexAccountFromAuth(auth: unknown): UsageAccount | undefined {
  const jwt = (auth as { tokens?: { id_token?: unknown } } | null)?.tokens
    ?.id_token;
  if (typeof jwt !== "string") return;
  const part = jwt.split(".")[1];
  if (!part || !/^[\w-]+={0,2}$/.test(part)) return;
  let claims: Record<string, unknown>;
  try {
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    claims = JSON.parse(
      new TextDecoder().decode(
        Uint8Array.from(
          atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "=")),
          (c) => c.charCodeAt(0),
        ),
      ),
    );
  } catch {
    return;
  }
  if (!claims || typeof claims !== "object") return;
  const openai = claims["https://api.openai.com/auth"] as
    Record<string, unknown> | undefined;
  const plan = openai?.chatgpt_plan_type;
  return parseUsageAccount({
    email: claims.email,
    plan:
      typeof plan === "string" && plan
        ? plan[0].toUpperCase() + plan.slice(1)
        : undefined,
  });
}

/** The key the runner compares to send a report again: the numbers, the account, and the read time in 10-minute steps
 *  (so the app's "as of" moves while the numbers stay). */
export const usageKey = (usage: SubscriptionUsage | undefined) =>
  JSON.stringify(
    USAGE_CLIENTS.map((c) => {
      const e = usage?.[c];
      return e
        ? [
            e.five_hour,
            e.seven_day,
            e.plan,
            e.account ?? null,
            Math.floor(e.at / 600_000),
          ]
        : null;
    }),
  );
