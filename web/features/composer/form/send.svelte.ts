import { untrack } from "svelte";
import type { ScheduleMenu } from "../ComposerMenuItems.svelte";
import type { ComposerEntry, ComposerState } from "../drafts";
import { composedText, composerError, goesAsFile } from "../model";
import type { ComposerProps } from "../types";
import { createTypingSender } from "../typing";
import { hasContent, hasText } from "./draft";
import { sayInField } from "./errors.svelte";
import type { FormField } from "./field.svelte";
import type { FormGate } from "./gate.svelte";
import type { DraftInvites } from "./invites.svelte";

type Given = {
  readonly props: ComposerProps;
  readonly draft: ComposerState;
  readonly entry: ComposerEntry;
  readonly field: FormField;
  readonly gate: FormGate;
  readonly invites: DraftInvites;
};
/** Sends what is in the box, now or at a time. */
export class FormSend {
  /** Yours to the others (typing.start / typing.end); a refused or lost one only shows less. */
  typing: ReturnType<typeof createTypingSender>;
  #given: Given;
  /** Over the room's limit the text goes as a .md file (drafts.ts submit): a quiet line says so, not an error. */
  asFile = $derived.by(() => goesAsFile(composedText(this.#given.draft)));
  /** "Programar envio": why what is in the box cannot wait for a time, or nothing. */
  #off = $derived.by(() => {
    const { draft, props } = this.#given,
      { t } = props.vb;
    if (props.answering) return t("responda agora");
    if (draft.attachments.length) return t("sem anexos por enquanto");
    if (this.asFile) return t("texto longo demais");
    return hasText(draft) || props.schedule?.count
      ? undefined
      : t("escreva antes");
  });
  constructor(given: Given) {
    this.#given = given;
    const { thread } = given.props;
    this.typing = createTypingSender(thread, (command) =>
      given.props.sendTyping?.(command),
    );
    $effect(() => given.props.schedule?.attach(this.#scheduleAt));
    $effect(() => () => this.typing.stop());
  }
  now = () => {
    const { draft, entry, gate, invites, props } = this.#given;
    if (!gate.open()) return;
    this.typing.stop();
    if (hasContent(draft)) props.onsend?.();
    const invite = invites.namedIn(draft.text, props.room);
    if (invite.length) invites.clear();
    void entry.submit({ invite, fileName: props.vb.t("mensagem.md") });
  };
  /** Null when it is done, else why not. */
  #scheduleAt = async (at: number): Promise<string | null> => {
    const { draft, entry, field, gate, invites, props } = this.#given;
    if (!gate.open() || this.#off) return this.#off ?? "";
    this.typing.stop();
    // Read before the wait: you can leave the room while it lasts, and its props go with it.
    const { t } = props.vb;
    const invite = invites.namedIn(draft.text, props.room);
    const refused = await entry.schedule(at, { invite });
    if (refused) return composerError(refused, t);
    if (!gate.active) return null;
    if (invite.length) invites.clear();
    props.schedule?.scheduled(at);
    // On a touch screen the focus opens the keyboard over the messages.
    if (!window.matchMedia("(pointer: coarse)").matches) field.focus();
    return null;
  };
  #pick = async (at: number) => {
    const refused = await this.#scheduleAt(at);
    if (refused) sayInField(refused);
  };
  /** "Programar envio" in the + menu. */
  get menu(): ScheduleMenu | undefined {
    const { draft, props } = this.#given,
      { schedule, vb } = props;
    if (!schedule) return;
    return {
      locale: vb.locale || "pt-BR",
      off: this.#off,
      list: !this.#off && !hasText(draft) ? schedule.openList : undefined,
      pick: (at) => void this.#pick(at),
      custom: schedule.openPicker,
    };
  }
}
/** The draft's queue follows the room: what was sent, and how to send and upload now. */
export function syncEntry(entry: ComposerEntry, props: ComposerProps) {
  $effect(() => {
    const { room, request, upload } = props;
    untrack(() => entry.sync(room, request, upload));
  });
}
