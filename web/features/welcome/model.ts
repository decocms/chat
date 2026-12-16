// The welcome conversation (Rafael, thread 346655ee, msgs 229 and 265): after the sign-in, a guide in the chat asks to
// connect your agent (Claude Code or Codex, or skip), then shows your rooms, how the chat works and makes a room. A
// preview behind a flag. The guide is a script, not a model: its lines follow from what you did (`WelcomeProgress`) and
// from what the server says now (`WelcomeLive`). Pure, so scripts/welcome.test.ts reads the same rules as the screen.
import { isSmartInboxId } from "../../../shared/dm";
import type { AgentGrant, AgentsResult, MeData } from "../../../shared/schemas";
import type { WelcomeCopyKey } from "./copy";

/** The flag: `?preview=welcome` turns it on in this browser, `?preview=welcome-off` turns it off. */
export const WELCOME_FLAG_KEY = "vb:preview-welcome";
export function welcomeFlag(
  search: string,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null,
): boolean {
  const asked = new URLSearchParams(search).get("preview");
  try {
    if (asked === "welcome") storage?.setItem(WELCOME_FLAG_KEY, "1");
    if (asked === "welcome-off") storage?.removeItem(WELCOME_FLAG_KEY);
    return storage?.getItem(WELCOME_FLAG_KEY) === "1";
  } catch {
    return asked === "welcome";
  }
}

/** The agents the guide offers: the two the runner opens today. */
export type WelcomeAgent = "claude" | "codex";
export const WELCOME_AGENTS: readonly WelcomeAgent[] = ["claude", "codex"];
export const AGENT_NAME: Record<WelcomeAgent, string> = {
  claude: "Claude Code",
  codex: "Codex",
};

/** What you did in the conversation, kept in this browser per person. */
export type WelcomeProgress = {
  pick: WelcomeAgent | null;
  /** When you picked: an agent that connects after it is yours. */
  pickedAt: number;
  skipped: boolean;
  created: { id: string; title: string } | null;
};
export const EMPTY_PROGRESS: WelcomeProgress = {
  pick: null,
  pickedAt: 0,
  skipped: false,
  created: null,
};
export const progressKey = (email: string) => `vb:welcome:${email}`;
export function readProgress(raw: string | null): WelcomeProgress {
  try {
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (!value || typeof value !== "object") return EMPTY_PROGRESS;
    const v = value as Partial<WelcomeProgress>;
    return {
      pick: v.pick === "claude" || v.pick === "codex" ? v.pick : null,
      pickedAt: typeof v.pickedAt === "number" ? v.pickedAt : 0,
      skipped: v.skipped === true,
      created:
        v.created &&
        typeof v.created.id === "string" &&
        typeof v.created.title === "string"
          ? { id: v.created.id, title: v.created.title }
          : null,
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

/** What the server says now: a computer of yours whose app can open the picked agent, and whether one is online. */
export type WelcomeLive = {
  /** A computer with the runner online that has the picked agent installed: one tap ("Conectar"). */
  machine: { id: string; name: string } | null;
  /** Your agent's @name when it is online, else null. */
  online: string | null;
  /** Waited long for the agent after the prompt was copied. */
  late: boolean;
};
export const NO_LIVE: WelcomeLive = {
  machine: null,
  online: null,
  late: false,
};

/** How long the guide waits for the agent before it says "Ainda não vi o seu agent". */
export const LATE_MS = 45_000;

/** The live state from the Inbox room's agents and your connected agents (GET /api/agents). */
export function liveOf(
  pick: WelcomeAgent | null,
  pickedAt: number,
  agents: Pick<AgentsResult, "machines" | "mine"> | null,
  grants: readonly AgentGrant[],
  now: number,
): WelcomeLive {
  if (!pick) return NO_LIVE;
  const mine = (agents?.mine ?? []).find((a) => a.kind === pick && a.online);
  const fresh = grants.some((g) => g.connected_at >= pickedAt);
  const online = mine ? mine.name : fresh ? pick : null;
  const found = (agents?.machines ?? []).find(
    (m) => m.online && m.kind !== "sandbox" && !!m.kinds?.[pick],
  );
  return {
    machine: found ? { id: found.id, name: found.name } : null,
    online,
    late: !online && now - pickedAt > LATE_MS,
  };
}

/** One line of the conversation. */
export type WelcomeLine =
  | { kind: "guide"; key: WelcomeCopyKey }
  | { kind: "you"; text: string }
  | { kind: "connect" }
  | { kind: "prompt" }
  | { kind: "machine" }
  | { kind: "agent" }
  | { kind: "rooms" }
  | { kind: "how" }
  | { kind: "create" }
  | { kind: "created" }
  | { kind: "inbox" };

/** The conversation so far: the guide's script, from what you did and what the server says. */
export function script(
  progress: WelcomeProgress,
  live: WelcomeLive,
  skipLabel: string,
): WelcomeLine[] {
  const lines: WelcomeLine[] = [
    { kind: "guide", key: "hi" },
    { kind: "guide", key: "what" },
    { kind: "guide", key: "ask" },
    { kind: "connect" },
  ];
  if (progress.pick) {
    lines.push({ kind: "you", text: AGENT_NAME[progress.pick] });
    if (live.machine && !live.online) lines.push({ kind: "machine" });
    else {
      lines.push({ kind: "guide", key: "webCopy" }, { kind: "prompt" });
      if (live.late && !live.online) lines.push({ kind: "guide", key: "help" });
    }
    if (live.online)
      lines.push({ kind: "agent" }, { kind: "guide", key: "showChat" });
  } else if (progress.skipped) {
    lines.push(
      { kind: "you", text: skipLabel },
      { kind: "guide", key: "skipped" },
    );
  }
  if (!live.online && !progress.skipped) return lines;
  lines.push(
    { kind: "guide", key: "roomsIn" },
    { kind: "rooms" },
    { kind: "guide", key: "how" },
    { kind: "how" },
    { kind: "guide", key: "createAsk" },
    { kind: "create" },
  );
  if (progress.created)
    lines.push(
      { kind: "you", text: progress.created.title },
      { kind: "guide", key: "created" },
      { kind: "created" },
    );
  if (live.online)
    lines.push({ kind: "guide", key: "toInbox" }, { kind: "inbox" });
  return lines;
}

/** The sidebar row: Boas-vindas, with what is left; once your agent is online, the Inbox. */
export type WelcomeRowState = "connect" | "skipped" | "online";
export const rowState = (
  progress: WelcomeProgress,
  live: WelcomeLive,
): WelcomeRowState =>
  live.online ? "online" : progress.skipped ? "skipped" : "connect";

/** Your rooms for the guide's cards: not DMs, groups or the Inbox, newest first, at most four. */
export const roomCards = (books: readonly MeData["books"][number][]) =>
  books
    .filter((b) => !b.dm && !b.group && !isSmartInboxId(b.id))
    .sort((a, b) => (b.updated_at ?? 0) - (a.updated_at ?? 0))
    .slice(0, 4);
