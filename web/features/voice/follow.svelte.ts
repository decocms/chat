import type { Playback } from "./playback.svelte";
import {
  lines,
  wordPlaces,
  wordsAt,
  wordUnder,
  type WordPlace,
} from "./wordPlaces";

/** The name of the words that are still to come, for `::highlight()` (VoiceText). */
const AHEAD = "voice-ahead";
/** The seconds of a `<audio>` are not exact: a word that you picked is there a moment before its start. */
const SLACK_MS = 20;
/** A mark is a little larger than its word. */
const ROOM = 2;
type Box = { x: number; y: number; width: number; height: number };
/** One empty list: the same one again draws nothing. */
const NONE: Box[] = [];

/** What the text of a voice message follows: its sound, and when each word starts. */
export type Follow = {
  playback: Playback;
  text: string;
  words: readonly number[] | undefined;
};

/** The text of a voice message while it plays: the word of this moment, the words to come, and a click on a word plays
 *  from there. It draws nothing in the text (wordPlaces.ts). The keyboard has the waveform, which is a slider. */
export function createFollow(props: () => Follow) {
  let places = $state.raw<WordPlace[]>([]);
  let hover = $state.raw<WordPlace | undefined>();
  // The text has another size or another place: the marks are measured again.
  let layout = $state.raw(0);
  let box: HTMLElement | null = null;
  let marks = $state.raw(NONE);
  /** The closed text moved to a line of its sound. */
  let moved = false;

  const started = $derived(props().playback.started);
  const following = $derived(started && !!places.length);
  /** The first word that is still to come. A number, so that nothing below runs again for each frame of the same word. */
  const next = $derived.by(() =>
    following ? wordsAt(places, props().playback.pos + SLACK_MS)[1] : 0,
  );
  /** The words that start with this one: a phrase, when its words have one time. */
  const together = (word: WordPlace | undefined) =>
    word ? places.slice(...wordsAt(places, word.start)) : [];

  /** A box for each line of these words, which are one after the other. */
  function boxes(words: readonly WordPlace[]): Box[] {
    // Before any measure: most texts never play.
    if (!words.length) return NONE;
    const from = box?.parentElement?.getBoundingClientRect();
    if (!from) return NONE;
    return lines(words.flatMap(({ range }) => [...range.getClientRects()])).map(
      (line) => ({
        x: line.left - from.left - ROOM,
        y: line.top - from.top - ROOM / 2,
        width: line.right - line.left + ROOM * 2,
        height: line.bottom - line.top + ROOM,
      }),
    );
  }
  /** Closed, the text has two lines: the line of the word comes to the top when it is not one of them. */
  function showLine(range: Range | undefined) {
    if (!box || !range) return;
    const line = range.getBoundingClientRect(),
      view = box.getBoundingClientRect();
    if (line.top < view.top - 2 || line.bottom > view.bottom + 2)
      box.scrollTop += line.top - view.top;
  }
  /** An effect: the marks of the words of this moment. */
  function mark() {
    void layout;
    const now = together(places[next - 1]);
    if (following) {
      moved = true;
      showLine(now[0]?.range);
    } else if (moved && box) {
      moved = false;
      box.scrollTop = 0;
    }
    marks = boxes(now);
  }
  /** An effect: the words to come, lighter. */
  function dim() {
    const from = following ? places[next] : undefined,
      to = places.at(-1);
    if (!from || !to || !("highlights" in CSS)) return;
    const range = document.createRange();
    range.setStart(from.range.startContainer, from.range.startOffset);
    range.setEnd(to.range.endContainer, to.range.endOffset);
    const ahead = CSS.highlights.get(AHEAD) ?? new Highlight();
    CSS.highlights.set(AHEAD, ahead);
    ahead.add(range);
    return () => void ahead.delete(range);
  }
  const under = (event: MouseEvent) =>
    event.target instanceof Element && event.target.closest("a,button")
      ? undefined
      : wordUnder(places, event.clientX, event.clientY);

  return {
    mark,
    dim,
    /** It plays, or it stopped in the middle, and its words have times. */
    get following() {
      return following;
    },
    /** Where the word of this moment is, and the word under the pointer. */
    get marks() {
      return marks;
    },
    get hover() {
      void layout;
      // A click plays from the time of the word, so all the words of that time are one.
      return boxes(together(hover));
    },
    /** The box of the text (its first element is the text). */
    text(node: HTMLElement) {
      const { text, words } = props();
      const inner = node.firstElementChild;
      if (!words?.length || !(inner instanceof HTMLElement)) return;
      box = inner;
      const find = () => {
        hover = undefined;
        places = wordPlaces(inner, text, words);
      };
      const measure = () => {
        layout++;
      };
      // A name that changed, or a link that became a chip.
      const changes = new MutationObserver(find),
        sizes = new ResizeObserver(measure);
      // The words have places only while the sound is started or the mouse is on the text: the browser moves each live
      // Range at each change of the page, so the words of a whole chat made its first draw slow.
      let watching = false,
        over = false;
      const begin = () => {
        if (watching) return;
        watching = true;
        find();
        changes.observe(inner, {
          childList: true,
          characterData: true,
          subtree: true,
        });
        sizes.observe(inner);
      };
      const end = () => {
        watching = false;
        changes.disconnect();
        sizes.disconnect();
        hover = undefined;
        places = [];
      };
      const click = (event: MouseEvent) => {
        // The end of a selection in this text is not a click on a word.
        const selection = getSelection();
        if (
          event.button ||
          (selection?.isCollapsed === false &&
            selection.containsNode(inner, true))
        )
          return;
        // A tap comes with no move before it.
        begin();
        const word = under(event);
        if (word) props().playback.playFrom(word.start);
        if (!over && !started) end();
      };
      const point = (event: PointerEvent) => {
        over = event.pointerType === "mouse";
        if (over) begin();
        hover = over ? under(event) : undefined;
      };
      const leave = () => {
        over = false;
        hover = undefined;
        if (!started) end();
      };
      $effect(() => {
        if (!started) return;
        begin();
        return () => {
          if (!over) end();
        };
      });
      node.addEventListener("click", click);
      node.addEventListener("pointermove", point);
      node.addEventListener("pointerleave", leave);
      return () => {
        end();
        node.removeEventListener("click", click);
        node.removeEventListener("pointermove", point);
        node.removeEventListener("pointerleave", leave);
        box = null;
      };
    },
  };
}
