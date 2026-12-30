import type { MeWait } from "../../../shared/schemas";
import type { z } from "zod";

type Wait = z.infer<typeof MeWait>;

/**
 * Your agents waiting on you (Gimenes #6602, #6617): the a<msg> waits of every room, the oldest first. Each is a
 * question that the plugin's hooks or the runner posted ("⏸ Seu Claude pede permissão", "❓ Seu Claude pergunta").
 * The user center counts them in one quiet line that opens the smart Inbox (InboxShortcut, computer only); they are answered there,
 * or in their room (Pamela, 2026-12-17).
 */
export const agentAsks = (waits: readonly Wait[] | undefined) =>
  (waits ?? [])
    .filter((wait) => /^a\d+$/.test(wait.ref))
    .slice()
    .sort((a, b) => a.ts - b.ts);
