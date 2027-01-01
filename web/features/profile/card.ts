import type { Snippet } from "svelte";
import type { ProfileResult } from "../../../shared/schemas";
import { agentProvider } from "../../lib/components/agent";
import { contextPercent } from "../room-sidebar/model";
import type { AgentLive } from "./agentLive";
import type { BotInfo } from "./botInfo";
import { profileText, type ProfileLang } from "./copy";

export type AgentCardProps = {
  /** Its person's email. */
  owner: string;
  /** Its @name in the room (claude, claude-2). */
  name: string;
  /** A bot's picture (shared/avatar.ts botAvatarUrl), the face its messages show. */
  picture?: string | null;
  /** A bot's card only: who made it (a display name, never an email) and when (the room's bots list). */
  botInfo?: (() => Promise<BotInfo | null>) | null;
  kind?: string | null;
  /** `@<handle>-<agent>` when the server said it (/a/:id); else made from its person's handle. */
  full?: string;
  live?: AgentLive | null;
  lang: ProfileLang;
  /** The /a/:id page's size. */
  large?: boolean;
  /** In the phone's drawer: the drawer is the card (sheet.ts). */
  sheet?: boolean;
  ago?: (ts: number) => string;
  /** Go to the message its current task answers. */
  onopen?: (msg: number, thread: string) => void;
  /** Your own agent's switch here. */
  ontoggle?: (on: boolean) => void;
  /** Wraps its person's mini avatar and handle (a click opens their card). */
  ownerTrigger?: Snippet<[Snippet, string]>;
  loadProfile?: (who: string) => Promise<ProfileResult | null>;
};

/** A small line on the foil. */
export const CARD_LINE = "truncate text-[0.6875rem] text-holo-muted";
/** A chip on the foil: its model, its machine. */
export const CARD_CHIP =
  "max-w-full truncate rounded-full bg-holo-line px-1.5 text-[0.625rem] leading-4 text-holo-foreground ring-1 ring-holo-line";

/** What picks its mark: what the room sees it run, else its kind, else its name. */
export const agentVia = ({ live, kind, name }: AgentCardProps) =>
  live?.kind ?? kind ?? name;

/** Its client's name: "Claude", "Codex", or "sandbox". */
export function clientLabel(card: AgentCardProps): string {
  if (card.live?.sandbox) return profileText(card.lang, "agentSandbox");
  const provider = agentProvider(agentVia(card));
  return provider === "codex"
    ? "Codex"
    : provider[0].toUpperCase() + provider.slice(1);
}

/** The tooltip of its account's line. */
export const accountTitle = (card: AgentCardProps, org: string | null) =>
  [
    profileText(card.lang, "agentUsageAccount", {
      client: clientLabel(card),
      machine: card.live?.machine ?? "",
    }),
    org,
  ]
    .filter(Boolean)
    .join(" · ");

/** How much of its context it used, in percent; null when the room does not know. */
export const contextUsed = ({ context }: AgentLive) =>
  context ? contextPercent(context.tokens, context.window) : null;
