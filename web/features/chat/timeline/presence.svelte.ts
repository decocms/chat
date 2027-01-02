import type { ChatProps } from "../../../app/chatTypes";
import { createPresenceLines } from "../presenceLine";
import { agentsNow, messageLines, taskNow } from "./presence";
import type { ChatRows } from "./rows.svelte";

/** What is under each message: who read it, who works, who is stopped. It also changes with the time. */
export function createChatPresence(props: () => ChatProps, rows: ChatRows) {
  const room = () => props().room,
    thread = () => props().thread;
  let now = $state.raw(Date.now());
  $effect(() => {
    const timer = setInterval(() => {
      now = Date.now();
    }, 30_000);
    return () => clearInterval(timer);
  });
  const agentsHere = () => agentsNow(room(), thread(), now);
  const agents = $derived.by(agentsHere);
  const epic = () => room().epics.find((one) => one.id === thread());
  const task = () =>
    taskNow(
      epic()?.tasks ?? (thread() === "main" ? (room().roomTasks ?? []) : []),
    );
  const lines = createPresenceLines();
  function underNow() {
    const { following = true, live = true } = props();
    const under = messageLines(room(), thread(), now, {
      rows: rows.all,
      replies: rows.replies,
      agents,
      task: task(),
    });
    const seen = lines.see(`${room().id}:${thread()}`, under.lines, {
      following,
      live,
    });
    return { ...seen, footers: under.footers, last: under.last };
  }
  const under = $derived.by(underNow);
  return {
    /** The chat's clock: up to 30 seconds late. */
    get now() {
      return now;
    },
    get statuses() {
      return agents.statuses;
    },
    /** An agent works in the thread, or is stopped in it. */
    get working() {
      return agents.workers.length > 0;
    },
    get footers() {
      return under.footers;
    },
    /** No message is here yet, and an agent works on the one that started the thread: its line stands alone. */
    get alone() {
      return under.last ? undefined : under.footers.get(0);
    },
    /** The message keeps the line under it. */
    hasLine: (key: string | number) => under.lines.has(key),
    isFresh: (key: string | number, face: string) =>
      under.fresh.has(`${key}|${face}`),
  };
}
