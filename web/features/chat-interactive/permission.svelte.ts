import { untrack } from "svelte";
import { askRule } from "../composer/asks";
import { answerOf, canAnswer } from "./model";
import { createInteractiveSession, idleState } from "./session";
import type { ChoicesProps } from "./types";

/** The event is from a button that is still in the page. */
const fromPage = (event: MouseEvent) =>
  event.currentTarget instanceof HTMLElement && event.currentTarget.isConnected;

/** A permission of your Claude: its answer, and what a click on Aprovar, "Aprovar sempre" or Negar sends. `props` gives
 *  the view's props, read when they are needed. */
export function createPermission(props: () => ChoicesProps) {
  let active = true;
  let status = $state.raw(idleState());
  let ruleFailed = $state.raw(false);
  const session = untrack(() =>
    createInteractiveSession(
      props().room.id,
      props().message.id,
      (next) => {
        status = next;
      },
      undefined,
      "permission",
    ),
  );
  const answer = $derived(answerOf(props().room, props().message));
  const actionable = $derived(
    canAnswer(props().room, props().message) && !props().choices.closed,
  );
  /** "Aprovar sempre para <host>", an option after Aprovar: the rule that it makes (the tool and the host of its URLs),
   *  or none. */
  const rule = $derived(askRule(props().message));
  const dispose = () => {
    active = false;
    session.dispose();
  };
  $effect(() => {
    const { room } = props();
    untrack(() => session.sync(room));
  });
  $effect(() => dispose);

  const takes = (event: MouseEvent) => active && actionable && fromPage(event);
  const reply = (value: "Aprovar" | "Negar") =>
    void session.reply(value, props().actions.request);
  /** The room keeps the rule (yours, for your agents in this room). */
  const keepRule = (made: NonNullable<typeof rule>) =>
    props()
      .actions.request({
        t: "approveRule.add",
        tool: made.tool,
        host: made.host ?? null,
      })
      .catch(() => ({ ok: false as const }));

  return {
    get status() {
      return status;
    },
    get answer() {
      return answer;
    },
    get actionable() {
      return actionable;
    },
    get rule() {
      return rule;
    },
    get ruleFailed() {
      return ruleFailed;
    },
    get busy() {
      return status.phase === "pending" || status.phase === "unconfirmed";
    },
    // One click, no confirmation (Gimenes #7427, #7430): Aprovar and Negar answer at once.
    approve(event: MouseEvent) {
      if (takes(event)) reply("Aprovar");
    },
    deny(event: MouseEvent) {
      if (takes(event)) reply("Negar");
    },
    /** "Aprovar sempre": the room keeps the rule, then Aprovar answers this ask. */
    async always(event: MouseEvent) {
      const made = rule;
      if (!made || !takes(event)) return;
      ruleFailed = false;
      const result = await keepRule(made);
      if (!active) return;
      if (result.ok) reply("Aprovar");
      else ruleFailed = true;
    },
    retry: () => session.retry(),
  };
}
export type Permission = ReturnType<typeof createPermission>;
