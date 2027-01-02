<script lang="ts">
  import { untrack } from "svelte";
  import { POLL_QUESTION_LIMIT } from "../../../../shared/composition";
  import type { ChatBridge } from "../../../app/chatTypes";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Input from "../../../lib/studio/Input.svelte";
  import Label from "../../../lib/studio/Label.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import Switch from "../../../lib/studio/Switch.svelte";
  import { errorText } from "../../snackbar/errors";
  import type { PollForm } from "./form";
  import { PollOptions } from "./options.svelte";
  import PollOption from "./PollOption.svelte";
  /** The form of a new poll: the question, its options, and what the room said of the last try. */
  let {
    form,
    t,
    open,
    close,
  }: {
    form: PollForm;
    t: ChatBridge["t"];
    /** False while the dialog closes: what you press then does nothing. */
    open: boolean;
    close: () => void;
  } = $props();
  const uid = $props.id();
  let element = $state.raw<HTMLFormElement | null>(null);
  const draft = untrack(() => form.state);
  const view = $derived(draft.current);
  const busy = $derived(
    view.pollPhase === "pending" || view.pollPhase === "unconfirmed",
  );
  const allowed = (event?: Event) =>
    open &&
    !!element?.isConnected &&
    (!event ||
      (event.currentTarget instanceof HTMLElement &&
        event.currentTarget.isConnected));
  const options = new PollOptions({
    get form() {
      return form;
    },
    get options() {
      return view.poll.options;
    },
    get busy() {
      return busy;
    },
    get element() {
      return element;
    },
    allowed,
  });
  function create(event: Event) {
    event.preventDefault();
    if (allowed(event)) void form.createPoll();
  }
  function ask(event: Event & { currentTarget: HTMLInputElement }) {
    if (allowed(event)) form.editPoll({ question: event.currentTarget.value });
  }
  function add(event: Event) {
    if (allowed(event)) void options.add();
  }
  function allowMany(multi: boolean) {
    if (allowed()) form.editPoll({ multi });
  }
  function keepDraft(event: Event) {
    if (allowed(event)) form.reviewPoll();
  }
  const problem = () =>
    view.pollError === "poll-invalid"
      ? t("Coloque pelo menos 2 opções.")
      : view.pollPhase === "unconfirmed"
        ? t("Ainda sem confirmação.")
        : t(errorText(view.pollError, "Votação não enviada."));
</script>

<form bind:this={element} class="grid gap-4" onsubmit={create}>
  <Label class="grid gap-2"
    >{t("Pergunta (ex.: Qual cruzeiro?)")}<Input
      required
      maxlength={POLL_QUESTION_LIMIT}
      value={view.poll.question}
      disabled={busy}
      oninput={ask}
    /></Label
  >
  <fieldset
    class="m-0 grid min-w-0 gap-2 border-0 border-t border-solid border-border p-0 pt-4"
  >
    <legend class="float-left p-0 text-sm font-medium">{t("Opções")}</legend>
    {#each view.poll.options as value, index (index)}<PollOption
        {options}
        {index}
        {value}
        {t}
      />{/each}
    <Button
      variant="ghost"
      size="sm"
      data-poll-add
      class="justify-self-start text-muted-foreground"
      disabled={!options.canAdd}
      onclick={add}><Icon icon="plus" size={16} />{t("Adicionar opção")}</Button
    >
  </fieldset>
  <label
    for={`${uid}-multi`}
    class="flex cursor-pointer items-center justify-between gap-3 border-t border-solid border-border pt-4"
    ><span>{t("Permitir várias respostas")}</span><Switch
      id={`${uid}-multi`}
      checked={view.poll.multi}
      disabled={busy}
      onCheckedChange={allowMany}
    /></label
  >
  {#if view.pollError}<p role="alert" class="m-0 text-sm text-destructive-text">
      {problem()}
    </p>{/if}
  {#if view.pollPhase === "unconfirmed"}<p
      class="m-0 text-xs text-muted-foreground"
    >
      {t("Confira a votação na sala.")}
    </p>
    <Button variant="outline" onclick={keepDraft}>{t("Manter rascunho")}</Button
    >{/if}
  <div class="flex justify-end gap-2">
    <Button variant="outline" onclick={close}>{t("Cancelar")}</Button><Button
      type="submit"
      disabled={busy}
      aria-busy={view.pollPhase === "pending" || undefined}
      >{#if view.pollPhase === "pending"}<Spinner size="2xs" />{/if}{t(
        "Criar votação",
      )}</Button
    >
  </div>
</form>
