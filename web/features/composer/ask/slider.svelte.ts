import { untrack } from "svelte";
import type { AskCardProps } from "../AskCard.svelte";
import type { AskMark } from "../askMarks";
import { AskAnswers } from "./answers.svelte";
import { AskFocus } from "./focus.svelte";

/** A question, by its id, or "Revisar". */
export type AskTab = number | "review";
type Given = {
  readonly props: AskCardProps;
  readonly marks: Readonly<Record<string, AskMark>>;
};
/** Which question is on screen. Only you change it: one that comes, or one that goes, never puts another one in its
 *  place. */
export class AskSlider {
  focus = new AskFocus();
  answers: AskAnswers;
  #at = $state.raw<AskTab | undefined>();
  #given: Given;
  current = $derived.by(() =>
    this.#given.props.asks.find((ask) => ask.id === this.#at),
  );
  constructor(given: Given) {
    this.#given = given;
    const { focus } = this,
      current = () => this.current;
    this.answers = new AskAnswers({
      get props() {
        return given.props;
      },
      get marks() {
        return given.marks;
      },
      get current() {
        return current();
      },
      focus,
      next: (from) => this.#advance(from),
    });
    this.#at = untrack(() => this.#first());
    // The question on screen was answered or closed elsewhere (the terminal, the user center): the card folds.
    $effect(() => {
      if (!this.current && !this.reviewing) untrack(given.props.onleft);
    });
    $effect(() => {
      void this.#at;
      untrack(given.props.onchanged);
    });
    $effect(() => untrack(() => focus.start(this.answers.rows.length)));
  }
  /** Several questions. */
  get on() {
    return this.#given.props.asks.length > 1;
  }
  get reviewing() {
    return this.on && this.#at === "review";
  }
  #first() {
    const { asks } = this.#given.props;
    return (
      asks.find((ask) => this.on && this.answers.of(ask) === undefined) ??
      asks[0]
    )?.id;
  }
  go = (to: AskTab) => {
    this.#at = to;
    if (to === "review") void this.focus.sendAll();
    else void this.focus.option(0, this.answers.rows.length);
  };
  step(by: number) {
    const { asks } = this.#given.props;
    const tabs: AskTab[] = [...asks.map((ask) => ask.id), "review"];
    const at = tabs.indexOf(
      this.reviewing ? "review" : (this.current?.id ?? -1),
    );
    const next = tabs[(at + by + tabs.length) % tabs.length];
    if (next !== undefined) this.go(next);
  }
  /** After an answer in a slider: the next question without one, else Revisar. */
  #advance(from: number) {
    if (!this.on) return false;
    const { asks } = this.#given.props,
      after = asks.findIndex((ask) => ask.id === from);
    const rest = [...asks.slice(after + 1), ...asks.slice(0, after)];
    const next = rest.find((ask) => this.answers.of(ask) === undefined);
    this.go(next ? next.id : "review");
    return true;
  }
}
