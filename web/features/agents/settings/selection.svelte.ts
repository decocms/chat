import { untrack } from "svelte";
import type { AgentAccountSession, AgentAccountState } from "../account";
import type { grantGroups } from "../model";
type Groups = ReturnType<typeof grantGroups>;

/** Which connections you picked to disconnect, and the question before they go. */
export function createGrantSelection(
  input: () => {
    owner: AgentAccountSession;
    view: AgentAccountState;
    groups: Groups;
  },
) {
  let selected = $state.raw<ReadonlySet<string>>(new Set()),
    asking = $state(false),
    target = $state.raw<string[]>([]),
    signature = $state("");
  let known = new Set<string>();
  const busy = $derived.by(() => {
    const { phase } = input().view;
    return phase === "pending" || phase === "unconfirmed";
  });
  const identity = (ids: readonly string[]) =>
    JSON.stringify(
      input().view.grants?.agents.filter((grant) => ids.includes(grant.id)),
    );
  /** The question is about the connections as you saw them. */
  const same = $derived(identity(target) === signature);
  /** The picks that left the list go; an unused connection comes picked, once. */
  function follow(groups: Groups) {
    const rows = groups.flatMap((group) => group.rows);
    const ids = new Set(rows.map((row) => row.grant.id));
    const stale = rows
      .filter((row) => row.stale && !known.has(row.grant.id))
      .map((row) => row.grant.id);
    selected = new Set([
      ...[...selected].filter((id) => ids.has(id)),
      ...stale,
    ]);
    known = ids;
  }
  $effect(() => {
    const { groups } = input();
    untrack(() => follow(groups));
  });
  $effect(() => {
    if (asking && !same) asking = false;
  });
  return {
    get selected() {
      return selected;
    },
    get busy() {
      return busy;
    },
    get asking() {
      return asking;
    },
    set asking(open) {
      asking = open;
    },
    get asked() {
      return target.length;
    },
    get confirmable() {
      return !busy && target.length > 0 && same;
    },
    pick(id: string, checked: boolean) {
      if (!input().owner.current()) return;
      const others = [...selected].filter((other) => other !== id);
      selected = new Set(checked ? [...others, id] : others);
    },
    /** All but the last used connection of each client. */
    pickOld() {
      selected = new Set(
        input().groups.flatMap((group) =>
          group.rows.slice(1).map((row) => row.grant.id),
        ),
      );
    },
    ask() {
      if (busy || !selected.size) return;
      target = [...selected];
      signature = identity(target);
      asking = true;
    },
    revoke() {
      const { owner } = input();
      if (!owner.current() || !asking || busy || !same) return;
      void owner.revoke(target);
    },
    /** You read that the last one is not confirmed. */
    review() {
      const { owner } = input();
      if (!owner.current()) return;
      owner.review();
      asking = false;
    },
  };
}
export type GrantSelection = ReturnType<typeof createGrantSelection>;
