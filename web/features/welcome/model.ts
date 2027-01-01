// The welcome conversation (Rafael, thread 346655ee, msgs 229 and 265): after the sign-in, a guide in the chat asks to
// connect your agent (Claude Code or Codex, or skip), then shows your rooms, how the chat works and makes a room. The
// onboarding of a new person (welcomeEligible). The guide is a script, not a model: its lines follow from what you did (`WelcomeProgress`) and
// from what the server says now (`WelcomeLive`). Pure: the screen reads these rules (scripts/welcome-browser.ts walks the flow).
import { isSmartInboxId } from "../../../shared/dm";
import type {
  OrgRoom,
  AgentGrant,
  AgentsResult,
  MeData,
  MeResult,
} from "../../../shared/schemas";
import { onboardingEligible } from "../onboarding/model";
import type { WelcomeCopyKey } from "./copy";

/** The flag, kept in this browser: `?preview=welcome` turns it on, `?preview=welcome-off` turns it off (and keeps it
 *  off: the old first-run dialog comes back), and `?preview=welcome-reset` or `?preview=welcome-fresh` turn it on and
 *  start the conversation over (fresh is the test link: every load of it is a first run). Neither on nor off: the
 *  welcome is the onboarding of a new person (`welcomeEligible`). */
export const WELCOME_FLAG_KEY = "vb:preview-welcome";
export function welcomeFlag(
  search: string,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null,
): { on: boolean; off: boolean; reset: boolean } {
  const asked = new URLSearchParams(search).get("preview");
  const reset = asked === "welcome-reset" || asked === "welcome-fresh";
  try {
    if (asked === "welcome" || reset) storage?.setItem(WELCOME_FLAG_KEY, "1");
    if (asked === "welcome-off") storage?.setItem(WELCOME_FLAG_KEY, "0");
    const kept = storage?.getItem(WELCOME_FLAG_KEY);
    return { on: kept === "1", off: kept === "0", reset };
  } catch {
    return {
      on: asked === "welcome" || reset,
      off: asked === "welcome-off",
      reset,
    };
  }
}

/** `?onboarding=1`: the team's link to go through the onboarding again, whoever you are (a room, or the onboarding
 *  finished). The shell runs the welcome from its start for that page, on a storage in memory (`memoryStorage`), so
 *  nothing saved is read or changed, and takes the param out of the URL (`stripped`: the URL without it, or null when
 *  it was not there). */
export function forcedOnboarding(href: string): {
  forced: boolean;
  stripped: string | null;
} {
  const url = new URL(href);
  if (!url.searchParams.has("onboarding"))
    return { forced: false, stripped: null };
  const forced = url.searchParams.get("onboarding") === "1";
  url.searchParams.delete("onboarding");
  return { forced, stripped: url.pathname + url.search + url.hash };
}
export type WelcomeStorage = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
>;
/** A storage that lives as long as the page: the forced onboarding's. */
export function memoryStorage(): WelcomeStorage {
  const kept = new Map<string, string>();
  return {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
    removeItem: (key) => void kept.delete(key),
  };
}

/** The welcome is the onboarding: it opens for the person the old first-run dialog opened for (onboardingEligible: no
 *  room yet, and that dialog not finished in this browser), in its place. Someone with a room is an existing person
 *  and never sees it, finished or not. The flag still turns it on or off in this browser. Once it opened, the shell
 *  keeps it on (WELCOME_FLAG_KEY), so the first room it makes does not end it. */
export const welcomeEligible = (
  me: MeResult | null,
  flag: { on: boolean; off: boolean },
  onboardingDone: boolean,
) => flag.on || (!flag.off && onboardingEligible(me, onboardingDone));

/** The agents the guide offers: the two the runner opens today. */
export type WelcomeAgent = "claude" | "codex";
export const WELCOME_AGENTS: readonly WelcomeAgent[] = ["claude", "codex"];
export const AGENT_NAME: Record<WelcomeAgent, string> = {
  claude: "Claude Code",
  codex: "Codex",
};
/** What the guide asks is the AI you use (Pamela, Dec 2026: "Qual IA você usa?"), not the tool: Claude opens Claude
 *  Code, ChatGPT opens Codex. Its button and your answer in the conversation say this name. */
export const AI_NAME: Record<WelcomeAgent, string> = {
  claude: "Claude",
  codex: "ChatGPT",
};

/** What you did in the conversation, kept in this browser per person. */
export type WelcomeProgress = {
  pick: WelcomeAgent | null;
  /** When you picked: an agent that connects after it is yours. */
  pickedAt: number;
  skipped: boolean;
  created: { id: string; title: string } | null;
  /** The room the welcome ended in: the one you made or the one of yours you picked (its last step). The welcome
   *  turns into that room, and your agent starts it there. */
  landed: { id: string; title: string } | null;
  /** The first run is over (you landed in a room): the whole product shows around it. */
  finished: boolean;
};
export const EMPTY_PROGRESS: WelcomeProgress = {
  pick: null,
  pickedAt: 0,
  skipped: false,
  created: null,
  landed: null,
  finished: false,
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
      landed:
        v.landed &&
        typeof v.landed.id === "string" &&
        typeof v.landed.title === "string"
          ? { id: v.landed.id, title: v.landed.title }
          : null,
      finished: v.finished === true,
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
  /** You approved your agent on the consent page (a new grant) and it has not called deco.chat yet (`used_at` null). */
  connecting: boolean;
};
export const NO_LIVE: WelcomeLive = {
  machine: null,
  online: null,
  late: false,
  connecting: false,
};

/** How long the guide waits for the agent before it says "Ainda não vi o seu agent". */
const LATE_MS = 60_000;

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
  // A new grant is your agent past the consent page; it is in once it has called deco.chat (`used_at`: null = never;
  // absent = an older grant with no record, taken as in).
  const fresh = grants.filter((g) => g.connected_at >= pickedAt);
  const used = fresh.some((g) => g.used_at !== null);
  const online = mine ? mine.name : used ? pick : null;
  const found = (agents?.machines ?? []).find(
    (m) => m.online && m.kind !== "sandbox" && !!m.kinds?.[pick],
  );
  return {
    machine: found ? { id: found.id, name: found.name } : null,
    online,
    late: !online && now - pickedAt > LATE_MS,
    connecting: !online && fresh.length > 0,
  };
}

/** One line of the conversation. */
export type WelcomeLine =
  | { kind: "guide"; key: WelcomeCopyKey }
  | { kind: "you"; text: string }
  | { kind: "connect" }
  | { kind: "prompt" }
  | { kind: "machine" }
  | { kind: "rooms" }
  | { kind: "org" }
  | { kind: "how" }
  | { kind: "create" };

/** What the guide knows about your rooms when it talks about them: how many rooms you are in (its cards) and how many
 *  are open to your company (null while it reads them). It talks only about what is there: no rooms, no line about
 *  them (Rafael: no empty sections). */
type WelcomeFacts = { rooms: number; org: number | null };
const SOME_ROOMS: WelcomeFacts = { rooms: 1, org: 1 };

/** What the guide says about your rooms follows what is there (no heading over an empty list). A room you join or make
 *  here does not count: the lines already said stay as they are. */
export function factsOf(
  books: readonly MeData["books"][number][],
  { created, landed }: WelcomeProgress,
  company: {
    open: readonly unknown[] | null;
    joined: readonly string[];
  },
): WelcomeFacts {
  const yours = roomCards(books).filter(
    ({ id }) =>
      !company.joined.includes(id) && id !== created?.id && id !== landed?.id,
  );
  return { rooms: yours.length, org: company.open?.length ?? null };
}

/** The conversation so far: the guide's script, from what you did and what the server says. */
export function script(
  progress: WelcomeProgress,
  live: WelcomeLive,
  skipLabel: string,
  facts: WelcomeFacts = SOME_ROOMS,
): WelcomeLine[] {
  const lines: WelcomeLine[] = [
    { kind: "guide", key: "hi" },
    { kind: "guide", key: "what" },
    { kind: "guide", key: "ask" },
    { kind: "connect" },
  ];
  if (progress.pick) {
    lines.push({ kind: "you", text: AI_NAME[progress.pick] });
    if (live.machine && !live.online) lines.push({ kind: "machine" });
    else {
      // Help when it takes long is the card's (Rafael, msg 427), not one more line of the guide.
      lines.push({ kind: "guide", key: "webCopy" }, { kind: "prompt" });
    }
    // @chat says your agent is in; it does not write a line in your agent's name (it never said it).
    if (live.online)
      lines.push(
        { kind: "guide", key: "agentIn" },
        { kind: "guide", key: "showChat" },
      );
    // "Conectar depois" while waiting for the agent (Pamela, thread 84a670d1): the AI you picked stays picked, and the
    // guide goes on as on a skip.
    else if (progress.skipped)
      lines.push(
        { kind: "you", text: skipLabel },
        { kind: "guide", key: "skipped" },
      );
  } else if (progress.skipped) {
    lines.push(
      { kind: "you", text: skipLabel },
      { kind: "guide", key: "skipped" },
    );
  }
  if (!live.online && !progress.skipped) return lines;
  if (facts.rooms > 0)
    lines.push({ kind: "guide", key: "roomsIn" }, { kind: "rooms" });
  // The company's rooms are still being read: the guide waits for them before it goes on.
  if (facts.org === null) return lines;
  if (facts.org > 0)
    lines.push({ kind: "guide", key: "roomsOpen" }, { kind: "org" });
  lines.push({ kind: "guide", key: "how" }, { kind: "how" });
  // The last step (Rafael, thread 346655ee): make a room, or pick one of yours. The welcome turns into that room, where
  // your agent starts it (no "try @" step, no button to the rest of the app: it comes in around the room).
  lines.push(
    { kind: "guide", key: facts.rooms > 0 ? "createOrPick" : "createAsk" },
    { kind: "create" },
  );
  if (progress.landed)
    lines.push(
      { kind: "you", text: progress.landed.title },
      { kind: "guide", key: "landing" },
    );
  return lines;
}

/** One line of the DM's history (the welcome, over): who said it, and the copy key or your own words. */
type HistoryLine =
  | { who: "guide"; key: WelcomeCopyKey; rooms?: string }
  | { who: "you"; text: string };
/** The welcome as the DM's history: each line reads on its own, with no card after it (Rafael). A line that led into
 *  a card says what came of it ("Você entrou em …", "Como funciona" with its points), or
 *  goes when nothing came of it (the prompt, the room you did not make or pick). Your own lines stay ("Claude Code",
 *  "Pular por agora", the room). */
export function historyOf(
  lines: readonly WelcomeLine[],
  had: { rooms: readonly string[]; joined: readonly string[] },
): HistoryLine[] {
  const out: HistoryLine[] = [];
  const list = (titles: readonly string[]) => titles.join(", ");
  lines.forEach((line, i) => {
    if (line.kind === "you")
      return void out.push({ who: "you", text: line.text });
    if (line.kind !== "guide") return;
    const next = lines[i + 1],
      after = lines[i + 2];
    switch (line.key) {
      // The prompt was for the copy: "O seu @claude chegou" says what came of it (online), and nothing did otherwise.
      case "webCopy":
        return;
      case "roomsIn":
        if (had.rooms.length)
          out.push({
            who: "guide",
            key: "historyRooms",
            rooms: list(had.rooms),
          });
        return;
      case "roomsOpen":
        if (had.joined.length)
          out.push({
            who: "guide",
            key: "historyJoined",
            rooms: list(had.joined),
          });
        return;
      // The ask for a room reads on its own only with the room you gave after it ("Lançamento do Q1").
      case "createAsk":
      case "createOrPick":
        if (next?.kind === "create" && after?.kind === "you")
          out.push({ who: "guide", key: line.key });
        return;
      default:
        out.push({ who: "guide", key: line.key });
    }
  });
  return out;
}

/** The sidebar row: Boas-vindas, with what is left; once your agent is online, the Inbox. */
/** "dm": the first run is over, and the conversation is your DM with @chat (its row is that DM's). */
export type WelcomeRowState = "connect" | "skipped" | "online" | "dm";
export const rowState = (
  progress: WelcomeProgress,
  live: WelcomeLive,
): WelcomeRowState =>
  progress.finished
    ? "dm"
    : live.online
      ? "online"
      : progress.skipped
        ? "skipped"
        : "connect";

/** Your rooms for the guide's cards: not DMs, groups or the Inbox, newest first, at most four. */
export const roomCards = (books: readonly MeData["books"][number][]) =>
  books
    .filter((b) => !b.dm && !b.group && !isSmartInboxId(b.id))
    .sort((a, b) => (b.updated_at ?? 0) - (a.updated_at ?? 0))
    .slice(0, 4);

/** The rooms to end the welcome in: yours, then the company's that you joined here. */
export function roomPicks(
  books: MeData["books"],
  company: { open: readonly OrgRoom[] | null; joined: readonly string[] },
) {
  const yours = roomCards(books);
  const entered = (company.open ?? []).filter(
    ({ id }) =>
      company.joined.includes(id) && !yours.some((room) => room.id === id),
  );
  return [...yours, ...entered];
}

/** How much of the product shows around the conversation in the first run (Rafael, msg 349: it opens clean, with only
 *  the chat, and the product comes in around it). 0: only the conversation. 1: the rail, with your rooms, when the guide
 *  shows them. 2: the conversation's header too, when it explains how the chat works. "all": the first run is over, and
 *  the sidebar comes in with the conversation as its "Boas-vindas" row. */
export type WelcomeReveal = 0 | 1 | 2 | "all";
const said = (shown: readonly WelcomeLine[], key: WelcomeCopyKey) =>
  shown.some((l) => l.kind === "guide" && l.key === key);
export function revealOf(
  progress: Pick<WelcomeProgress, "finished" | "skipped">,
  shown: readonly WelcomeLine[],
): WelcomeReveal {
  if (progress.finished) return "all";
  // On "Pular" the product comes in after the guide answered it, not before.
  if (progress.skipped && said(shown, "skipped")) return "all";
  if (shown.some((l) => l.kind === "how")) return 2;
  if (said(shown, "roomsIn") || said(shown, "roomsOpen")) return 1;
  return 0;
}
/** How long the guide takes before its next line: a line of the guide reads as typed, a card comes at once after it. */
/** The guide's pause before its next line, as if you read the one before (Rafael, msg 409): 600 ms, and 25 ms for each
 *  word of the line before, at most 1.6 s. Your own lines and cards follow at once (150 or 250 ms). With reduced
 *  motion nothing waits. */
const READ_BASE_MS = 600,
  READ_WORD_MS = 25,
  READ_MAX_MS = 1600,
  /** One more second before a new part of the conversation (your rooms, the company's, how it works, the room to
   *  start in), so one part is read before the next comes in. */
  SECTION_MS = 1000;
export const SECTION_KEYS: ReadonlySet<WelcomeCopyKey> =
  new Set<WelcomeCopyKey>([
    "roomsIn",
    "roomsOpen",
    "how",
    "createAsk",
    "createOrPick",
  ]);
export function lineDelay(
  line: WelcomeLine,
  before = "",
  reduced = false,
): number {
  if (reduced) return 0;
  if (line.kind === "you") return 150;
  if (line.kind !== "guide") return 250;
  const words = before.trim() ? before.trim().split(/\s+/).length : 0;
  const read = Math.min(READ_BASE_MS + READ_WORD_MS * words, READ_MAX_MS);
  return SECTION_KEYS.has(line.key) ? read + SECTION_MS : read;
}

/** The room name the guide suggests while you type what the room is about: the part before "com"/"with" (who it is
 *  with), its first letter up, at most 48 characters. */
export function suggestTitle(text: string): string {
  const what = text
    .split(/[,;]|\s(?:com|with)\s/i)[0]
    ?.replace(/\s+/g, " ")
    .trim();
  if (!what) return "";
  const title = what.charAt(0).toUpperCase() + what.slice(1);
  return title.length > 48 ? `${title.slice(0, 47).trimEnd()}…` : title;
}
/** The DM with @chat (the welcome, over) is the open page: a reload opens it again (AppShell). Holds the email. */
export const WELCOME_DM_OPEN_KEY = "vb:welcome-dm-open";
/** The first run was over in this browser (`WELCOME_DONE_KEY`): the shell draws the product at once, so a returning
 *  person never sees the rail and the sidebar hide; a first run draws only the conversation from the first paint. */
export const WELCOME_DONE_KEY = "vb:welcome-done";
/** With the company's open rooms past this many, the list has a search. */
export const ORG_SEARCH_AT = 6;
export const filterRooms = <T extends { title: string }>(
  rooms: readonly T[],
  query: string,
) => {
  const q = query.trim().toLowerCase();
  return q
    ? rooms.filter((r) => r.title.toLowerCase().includes(q))
    : [...rooms];
};

/** The ways to show the wait for your agent (Rafael, msg 427), to try live with `?waiting=` on the welcome: a, a calm
 *  status; b, a live checklist; c, your agent's face that lights up; mix (the default), c's face with b's current step
 *  as its status line. */
type WaitingStyle = "mix" | "a" | "b" | "c";
export function waitingStyle(search: string): WaitingStyle {
  const asked = new URLSearchParams(search).get("waiting");
  return asked === "a" || asked === "b" || asked === "c" ? asked : "mix";
}
/** The mix's status line: where you are, in plain words. */
export type WaitingStep = "copy" | "paste" | "connecting" | "online";
export const waitingStep = (
  copied: boolean,
  live: Pick<WelcomeLive, "online" | "connecting">,
): WaitingStep =>
  live.online
    ? "online"
    : live.connecting
      ? "connecting"
      : copied
        ? "paste"
        : "copy";
export type StepState = "done" | "current" | "todo";
/** The live checklist (style b): copy the prompt, paste it in your agent, your agent online. A step checks itself when
 *  it happens: the copy click, then your agent online (the server cannot see the paste, so step 2 checks with step 3).
 *  Late, the help shows at the step where you stopped. */
export function waitingSteps(
  copied: boolean,
  online: boolean,
  late: boolean,
): { steps: [StepState, StepState, StepState]; helpAt: 0 | 1 | null } {
  if (online) return { steps: ["done", "done", "done"], helpAt: null };
  if (!copied)
    return { steps: ["current", "todo", "todo"], helpAt: late ? 0 : null };
  return { steps: ["done", "current", "todo"], helpAt: late ? 1 : null };
}
