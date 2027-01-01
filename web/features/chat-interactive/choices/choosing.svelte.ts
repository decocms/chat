import { untrack } from "svelte";
import { answerOf, canAnswer } from "../model";
import type { ChoicesProps } from "./types";

/** "Outro…": no option of the agent's, the person writes the answer. */
export const OTHER = -1;

/** The options picked in an agent's question. A pick only fills the reply box: nothing is sent yet. `props` gives the
 *  view's props, read when they are needed. */
export function createChoosing(props: () => ChoicesProps) {
  let active = true;
  let selected = $state.raw<readonly number[]>([]);
  let previous = untrack(() => props().message.choices);
  const forget = (source: string | null | undefined) => {
    previous = source as typeof previous;
    selected = [];
  };
  const dispose = () => {
    active = false;
  };
  $effect(() => {
    const source = props().message.choices;
    if (source !== previous) untrack(() => forget(source));
  });
  $effect(() => dispose);

  const answer = $derived(answerOf(props().room, props().message));
  const actionable = $derived(
    canAnswer(props().room, props().message) && !props().choices.closed,
  );
  /** The room still has this question, and it is yours to answer. */
  function takes() {
    const { room, message, choices } = props();
    const canonical =
      room.messages.find((m) => m.id === message.id) ||
      room.origins?.find((m) => m.id === message.id);
    return (
      active &&
      !!canonical &&
      canonical.choices === message.choices &&
      canAnswer(room, canonical) &&
      !choices.closed
    );
  }
  function after(index: number, checked: boolean) {
    if (!props().choices.multi) return [index];
    const others = selected.filter((i) => i !== index);
    return checked ? [...others, index].sort((a, b) => a - b) : others;
  }

  return {
    get answer() {
      return answer;
    },
    get actionable() {
      return actionable;
    },
    isOn: (index: number) => selected.includes(index),
    /** One option: a click on it, again with `multi`, takes it out. */
    toggle(index: number) {
      if (!takes()) return;
      const { message, choices, actions } = props();
      const checked = !choices.multi || !selected.includes(index);
      selected = after(index, checked);
      const text =
        index === OTHER && checked
          ? ""
          : selected
              .filter((i) => i !== OTHER)
              .map((i) => choices.options[i])
              .join(" · ");
      actions.draftReply({
        messageId: message.id,
        thread: message.thread,
        text,
      });
    },
  };
}
export type Choosing = ReturnType<typeof createChoosing>;
