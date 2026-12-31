import { untrack } from "svelte";
import { getPtr, liveElement, setPtr, type Card } from "../../../shared/card";
import { appRouteTarget } from "../apps/model";
import { createCardFile } from "./cardFile.svelte";
import { answerOf, canAnswer, inlineCardNodes } from "./model";
import { createInteractiveSession, idleState } from "./session";
import type { CardItem, CardViewProps } from "./types";

/** The card's own state without `$file`, which is only the name of the room file to read (cardFile.svelte.ts). */
function inlineState(card: Card): object {
  const { $file: _, ...rest } = card.state ?? {};
  return rest;
}
/** The event is from a control that is still in the page. */
const fromPage = (event: MouseEvent) =>
  event.currentTarget instanceof HTMLElement && event.currentTarget.isConnected;

/** A card on the screen: its inputs, the table that is open in full screen, and the answer to its buttons. `props`
 *  gives the view's props, read when they are needed. */
export function createCardBody(props: () => CardViewProps) {
  let active = true;
  let status = $state.raw(idleState());
  let expanded = $state.raw<string | null>(null);
  /** The card's own state (inputs, setState buttons): per viewer, in memory, never posted. */
  let local = $state.raw<unknown>(untrack(() => inlineState(props().card)));
  let previousCard = untrack(() => props().card);

  const reset = (card: Card) => {
    previousCard = card;
    expanded = null;
    local = inlineState(card);
    file.forget();
  };
  $effect(() => {
    const { card } = props();
    if (card !== previousCard) untrack(() => reset(card));
  });
  const file = createCardFile(props, (data) => {
    local = { ...inlineState(props().card), ...data };
  });
  const session = untrack(() => {
    const { room, message, readOnly } = props();
    return readOnly || !message
      ? null
      : createInteractiveSession(room.id, message.id, (next) => {
          status = next;
        });
  });
  const dispose = () => {
    active = false;
    file.dispose();
    session?.dispose();
  };
  $effect(() => {
    const { room } = props();
    untrack(() => session?.sync(room));
  });
  $effect(() => dispose);

  /** The message whose buttons answer; none in a doc. */
  const asked = () => (props().readOnly ? undefined : props().message);
  const inline = $derived(inlineCardNodes(props().card));
  const answer = $derived.by(() => {
    const message = asked();
    return message && answerOf(props().room, message);
  });
  const actionable = $derived.by(() => {
    const message = asked();
    return !!message && canAnswer(props().room, message);
  });
  const write = (bind: string, value: unknown) => {
    local = setPtr(local, bind, value);
  };

  return {
    get card() {
      return props().card;
    },
    t: ((text, vars) => props().vb.t(text, vars)) as CardViewProps["vb"]["t"],
    get vb() {
      return props().vb;
    },
    file,
    get status() {
      return status;
    },
    retry: () => session?.retry(),
    /** The element with its state in it, or null when it does not show now. */
    element: (id: string, item?: CardItem) =>
      liveElement(props().card, id, { state: local, item }, props().room.id),
    // ---- its own state ----
    read: (bind: string) => getPtr(local, bind),
    write,
    run(action: Record<string, unknown>) {
      const changes = action.setState;
      if (changes && typeof changes === "object")
        for (const [bind, value] of Object.entries(changes)) write(bind, value);
    },
    // ---- tables and charts ----
    /** Small enough to show in the card; a big one opens in full screen. */
    isInline: (id: string) => inline.has(id),
    isExpanded: (id: string) => expanded === id,
    expand(id: string, open: boolean) {
      expanded = open ? id : null;
    },
    // ---- the answer ----
    get answer() {
      return answer;
    },
    get actionable() {
      return actionable;
    },
    get busy() {
      return status.phase === "pending" || status.phase === "unconfirmed";
    },
    reply(value: string, event: MouseEvent) {
      const { actions } = props();
      const request = "request" in actions ? actions.request : undefined;
      if (active && session && request && actionable && fromPage(event))
        void session.reply(value, request);
    },
    navigate(url: string, event: MouseEvent) {
      if (!active || !fromPage(event)) return;
      const { actions } = props();
      const m = /^#m(\d+)$/.exec(url);
      if (m) {
        const id = Number(m[1]);
        if (Number.isSafeInteger(id)) actions.navigate(id);
      } else if (url.startsWith("#app:")) {
        const target = appRouteTarget(url);
        if (target?.tool !== undefined)
          actions.openApp?.({
            connection: target.connection,
            tool: target.tool,
            ...(target.args ? { args: target.args } : {}),
          });
      } else if (url.startsWith("#e"))
        actions.navigateRich?.({ kind: "thread", id: url.slice(2) });
      else if (url.startsWith("#doc"))
        actions.navigateRich?.({ kind: "document", id: url.split(":")[1] });
    },
  };
}
export type CardBody = ReturnType<typeof createCardBody>;
