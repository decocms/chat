import { tick } from "svelte";
import { renamedTitle, renameThread } from "../../room-sidebar/threadActions";
import type { RoomBarTitleProps } from "../RoomBarTitle.svelte";
import type { BarTitle } from "./title.svelte";

/** The thread's new name, in the title's place. */
export class TitleRename {
  editing = $state(false);
  draft = $state("");
  field = $state.raw<HTMLInputElement | null>(null);
  pencil = $state.raw<HTMLButtonElement | null>(null);
  #props: RoomBarTitleProps;
  #title: BarTitle;
  /** Derived: a room event gives the same thread again, and that must not close the field while you type. */
  #thread = $derived.by(() => this.#props.thread);
  constructor(props: RoomBarTitleProps, title: BarTitle) {
    this.#props = props;
    this.#title = title;
    // Another thread, or the right to rename gone: the field closes without saving.
    $effect(() => {
      void this.#thread;
      if (!title.renamable) this.editing = false;
      return () => {
        this.editing = false;
      };
    });
  }
  start = async () => {
    if (!this.#title.renamable) return;
    this.draft = this.#title.text ?? "";
    this.editing = true;
    await tick();
    this.field?.focus();
    this.field?.select();
  };
  save = () => {
    if (!this.editing) return;
    this.editing = false;
    const { owner, vb } = this.#props,
      { epic, text } = this.#title;
    const next = renamedTitle(this.draft, text ?? "");
    if (next && epic)
      void renameThread(
        owner,
        epic,
        next,
        (notice, action) => vb.notice?.(notice, action),
        vb.t,
      );
  };
  /** Esc: the old title is back, and the keyboard is on the pencil. */
  async cancel() {
    this.editing = false;
    await tick();
    this.pencil?.focus();
  }
}
