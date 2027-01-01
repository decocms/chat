import { isBotOwner } from "../chat/model";
import type { BotInfo } from "./botInfo";
import type { ProfileLang } from "./copy";

/** Whose card a CardPopover opens. */
export type CardSubject = {
  /** The person (an agent's: its person). */
  email: string;
  /** The agent, when it is one: its @name here and kind. */
  agent?: { name: string; kind?: string | null };
  /** A bot's own picture (its messages' face): its card shows it, not an agent's mark. */
  picture?: string | null;
  /** A bot's card: who made it and when (AgentCard). */
  botInfo?: (() => Promise<BotInfo | null>) | null;
  lang?: ProfileLang;
  /** Your DM with the person (only a person's card has the button). */
  ondm?: (email: string) => void;
};

/** A bot's synthetic owner (bot-…@channel.invalid) is internal: it never goes in the page, not even an attribute. */
export function cardKey({ email, agent }: CardSubject): string {
  if (!agent) return email;
  return isBotOwner(email) ? `bot/${agent.name}` : `${email}/${agent.name}`;
}
