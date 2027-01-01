import { tick } from "svelte";
import {
  POLL_MAX_OPTIONS,
  POLL_MIN_OPTIONS,
} from "../../../../shared/composition";
import type { PollForm } from "./form";

type Given = {
  readonly form: PollForm;
  /** The options as the draft has them now. */
  readonly options: readonly string[];
  /** The poll is on its way: nothing changes. */
  readonly busy: boolean;
  readonly element: HTMLFormElement | null;
  /** The dialog is open and the form is on the page. */
  allowed(event?: Event): boolean;
};
/** The options of a poll that you write: add one, remove one, and Enter that goes down the list. */
export class PollOptions {
  #given: Given;
  constructor(given: Given) {
    this.#given = given;
  }
  get busy() {
    return this.#given.busy;
  }
  get canAdd() {
    return !this.busy && this.#given.options.length < POLL_MAX_OPTIONS;
  }
  get canRemove() {
    return !this.busy && this.#given.options.length > POLL_MIN_OPTIONS;
  }
  get #fields() {
    return this.#given.element?.querySelectorAll<HTMLInputElement>(
      "[data-poll-option] input",
    );
  }
  edit(index: number, value: string) {
    const { form, options, allowed } = this.#given;
    if (!allowed()) return;
    form.editPoll({
      options: options.map((previous, i) => (i === index ? value : previous)),
    });
  }
  /** Adds an empty option at the end and puts the cursor in it. */
  async add() {
    const { form, options, allowed } = this.#given;
    if (!allowed() || !this.canAdd) return;
    form.editPoll({ options: [...options, ""] });
    await tick();
    const fields = this.#fields;
    fields?.[fields.length - 1]?.focus();
  }
  remove(index: number, event: Event) {
    const { form, options, allowed } = this.#given;
    if (!allowed(event) || !this.canRemove) return;
    form.editPoll({ options: options.filter((_, i) => i !== index) });
  }
  /** Enter moves down the list; in the last option it opens a new one instead of submitting. */
  enter(index: number, event: KeyboardEvent) {
    if (event.key !== "Enter" || event.isComposing || event.shiftKey) return;
    const last = index === this.#given.options.length - 1;
    if (last && !this.canAdd) return;
    event.preventDefault();
    if (last) void this.add();
    else this.#fields?.[index + 1]?.focus();
  }
}
