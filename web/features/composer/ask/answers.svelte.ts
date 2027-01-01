import type { Message } from "../../../../shared/room";
import type { AskCardProps } from "../AskCard.svelte";
import { askMarkKey, askMarks, NO_MARK, type AskMark } from "../askMarks";
import { answerText, askChoices, askRule } from "../asks";
import type { AskFocus } from "./focus.svelte";
import { askRows } from "./rows";

type Given = {
  readonly props: AskCardProps;
  readonly marks: Readonly<Record<string, AskMark>>;
  readonly focus: AskFocus;
  /** The question on screen. */
  readonly current: Message | undefined;
  /** It has an answer: the next one of the slider. False when it is the only one. */
  next(from: number): boolean;
};
/** Your answers: what you mark, and what is sent. They stay in askMarks.ts until the room takes them. */
export class AskAnswers {
  #given: Given;
  choices = $derived.by(() => {
    const { current } = this.#given;
    return current ? askChoices(current) : undefined;
  });
  /** "Aprovar sempre para <host>": the rule that this permission makes (its tool and the host of its URLs), or none. */
  rule = $derived.by(() => {
    const { current } = this.#given;
    return current ? askRule(current) : null;
  });
  rows = $derived.by(() => askRows(this.choices, this.rule));
  constructor(given: Given) {
    this.#given = given;
  }
  get #props() {
    return this.#given.props;
  }
  #key(ask: Message) {
    const { room } = this.#props;
    return askMarkKey(room.me, room.id, ask.id);
  }
  #mark(ask: Message) {
    return this.#given.marks[this.#key(ask)] ?? NO_MARK;
  }
  of = (ask: Message) => this.#mark(ask).answer;
  /** The options marked in the question on screen. */
  get picked() {
    const { current } = this.#given;
    return current ? this.#mark(current).picked : NO_MARK.picked;
  }
  get all() {
    return this.#props.asks.every((ask) => this.of(ask) !== undefined);
  }
  get some() {
    return this.#props.asks.some((ask) => this.of(ask) !== undefined);
  }
  /** The row `index` is marked. */
  on(index: number) {
    const { current } = this.#given,
      { choices } = this,
      row = this.rows[index];
    if (!current || !choices || row?.kind !== "option") return false;
    return choices.multi
      ? this.picked.includes(row.at)
      : this.of(current) === choices.options[row.at];
  }
  /** The answer of the question on screen: sent at once when it is the only one, else kept for "Enviar tudo". */
  #answer(text: string) {
    const { current: ask, next } = this.#given;
    if (!ask || this.#props.sending || !text.trim()) return;
    askMarks.set(this.#key(ask), { answer: text });
    if (!next(ask.id)) this.#props.onanswer([{ ask, text }]);
  }
  #toggle(ask: Message, at: number) {
    const now = this.picked;
    askMarks.set(this.#key(ask), {
      picked: now.includes(at) ? now.filter((i) => i !== at) : [...now, at],
    });
  }
  choose = (index: number) => {
    const { current: ask, focus } = this.#given,
      { choices, rule } = this,
      row = this.rows[index];
    if (!ask || !choices || this.#props.sending || !row) return;
    focus.hold(index);
    if (row.kind === "type") this.#type(ask);
    else if (row.kind === "always") {
      if (rule) this.#props.onalways(ask, rule);
    } else if (choices.multi) this.#toggle(ask, row.at);
    else this.#answer(choices.options[row.at]!);
  };
  /** The options marked in a multi-select, as the text of its answer. */
  get #marked() {
    return this.choices ? answerText(this.choices, this.picked, "") : "";
  }
  confirm = () => this.#answer(this.#marked);
  /** "Outra coisa…": the composer takes over. On a question, it answers that question (the options picked in a
   *  multi-select come along). */
  #type(ask: Message) {
    this.#props.ontype(ask, (this.choices?.multi && this.#marked) || undefined);
  }
  sendAll = () => {
    const { asks, sending, onanswer } = this.#props;
    if (sending) return;
    onanswer(
      asks.flatMap((ask) => {
        const text = this.of(ask);
        return text === undefined ? [] : [{ ask, text }];
      }),
    );
  };
}
