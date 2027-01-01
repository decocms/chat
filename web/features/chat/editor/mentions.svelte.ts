import type { ChatBridge } from "../../../app/chatTypes";
import type { Room } from "../../../../shared/room";
import { mentionPicks } from "../../composer/model";

type Picks = NonNullable<ReturnType<typeof mentionPicks>>;
const NO_LIST: Pick<Picks, "start" | "items"> = { start: 0, items: [] };
const NO_AGENTS: NonNullable<ChatBridge["mentionAgents"]> = [];
/** A press on a row takes the focus from the box first: the list waits for the press. */
const BLUR_MS = 100;

/**
 * The composer's @ list (mentionPicks) in the editor: the room's people and agents. A pick inserts the plain @handle,
 * the same text the rest of the box shows; the server links it on save, as it links a new message. No "Convidar"
 * rows: an edit brings no one into the room.
 */
export function createEditorMentions(
  props: () => { room: Room; vb: ChatBridge },
  box: {
    readonly text: string;
    /** Puts a text in place of a part of the box, and the caret after it. */
    put: (start: number, end: number, inserted: string) => void;
  },
) {
  let caret = $state.raw(box.text.length),
    at = $state.raw(0),
    closed = $state.raw(true);
  let blurTimer: ReturnType<typeof setTimeout> | undefined;
  const picks = $derived.by(() => {
    if (closed) return NO_LIST;
    const { room, vb } = props();
    return (
      mentionPicks(
        box.text,
        caret,
        room,
        vb.knownNames,
        vb.mentionAgents ?? NO_AGENTS,
      ) ?? NO_LIST
    );
  });
  const selected = $derived(at % (picks.items.length || 1));

  function choose(index: number) {
    const { start, items } = picks,
      pick = items[index];
    if (!pick) return;
    const end = caret,
      inserted = `@${pick.handle} `;
    caret = start + inserted.length;
    closed = true;
    box.put(start, end, inserted);
  }
  const close = () => {
    closed = true;
  };
  const move = (by: number) => {
    at = (selected + by) % picks.items.length;
  };
  const KEYS: Record<string, (event: KeyboardEvent) => void> = {
    ArrowDown: () => move(1),
    ArrowUp: () => move(picks.items.length - 1),
    Enter: () => choose(selected),
    Tab: () => choose(selected),
    // Closes the list only; a second Esc cancels the edit.
    Escape: (event) => {
      event.stopPropagation();
      close();
    },
  };
  const track = (event: { currentTarget: HTMLTextAreaElement }) => {
    const { selectionStart, selectionEnd } = event.currentTarget;
    if (selectionStart === selectionEnd) caret = selectionStart;
  };
  $effect(() => () => clearTimeout(blurTimer));
  return {
    get items() {
      return picks.items;
    },
    get selected() {
      return selected;
    },
    choose,
    track,
    /** A key for the open list. False: the key is the box's. */
    key(event: KeyboardEvent) {
      const act = picks.items.length ? KEYS[event.key] : undefined;
      if (!act) return false;
      event.preventDefault();
      act(event);
      return true;
    },
    typed(event: { currentTarget: HTMLTextAreaElement }) {
      track(event);
      at = 0;
      closed = false;
    },
    focus: () => clearTimeout(blurTimer),
    blur() {
      blurTimer = setTimeout(close, BLUR_MS);
    },
  };
}
