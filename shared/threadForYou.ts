// Is a thread "for you"? One rule for the room sidebar's "Pra você" chip (web/features/room-sidebar/inbox.ts) and for
// the server's u<thread> wait (src/book.ts unreadWaits), "Novidade numa conversa sua" (Gimenes): an open thread where
// you wrote, where you were mentioned, where your agent wrote or reacted, or where something waits on you. Browser-safe.

/** A thread's message as the rule reads it. */
export type ThreadLine = {
  author: string;
  kind?: string | null;
  reactions?: Readonly<Record<string, readonly string[]>> | null;
};

const isAgentLine = (line: ThreadLine) =>
  line.kind === "agent" || line.author === "ai";
/** I wrote it (a person's message). */
export const mine = (line: ThreadLine, me: string) =>
  line.author === me && !isAgentLine(line);
/** My agent wrote it. */
export const myAgents = (line: ThreadLine, me: string) =>
  line.author === me && isAgentLine(line);
/** My agent reacted to it. */
export const myAgentReacted = (line: ThreadLine, me: string) =>
  Object.values(line.reactions ?? {}).some((who) =>
    who.includes(`${me}#agent`),
  );

/** The For-you rule. Done threads are never for you (they are only in Done). */
export function forYou(row: {
  done: boolean;
  wrote: boolean;
  mentioned: boolean;
  agentWrote: boolean;
  need: boolean;
}) {
  return (
    !row.done && (row.wrote || row.mentioned || row.agentWrote || row.need)
  );
}

/** The u<thread> wait's ref: one per thread and person, whatever the number of new messages. */
export const unreadWaitRef = (thread: string) => `u${thread}`;
export const isUnreadWait = (wait: { ref: string }) => wait.ref.startsWith("u");

/** Who gets the thread's u wait for a new message: the `people` the thread is for (forYou, from its messages and
 *  `mentions`, the emails each message's refs name), except its author (their own or their agent's message) and who
 *  is looking at the thread now (`seen`). `need` is left to the caller: the server adds the people with a wait in the
 *  thread in the same D1 statement. The main thread never makes one: only its mentions count (m waits). */
export function unreadWaitTargets(input: {
  thread: string;
  done: boolean;
  author: string;
  people: readonly string[];
  lines: readonly (ThreadLine & { mentions?: readonly string[] })[];
  seen?: Iterable<string>;
}): string[] {
  if (input.thread === "main" || input.done) return [];
  const seen = new Set(input.seen ?? []);
  return input.people.filter((me) => {
    if (me === input.author || seen.has(me)) return false;
    let wrote = false,
      agentWrote = false,
      mentioned = false;
    for (const line of input.lines) {
      if (mine(line, me)) wrote = true;
      else if (myAgents(line, me) || myAgentReacted(line, me))
        agentWrote = true;
      if (line.mentions?.includes(me)) mentioned = true;
      if (wrote) break;
    }
    return forYou({ done: false, wrote, mentioned, agentWrote, need: false });
  });
}
