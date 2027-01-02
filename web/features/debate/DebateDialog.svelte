<script lang="ts">
  import { untrack } from "svelte";
  import type { RefAgents } from "../../../shared/refs/format";
  import { DEBATE_GOAL_MAX, type Room } from "../../../shared/room";
  import type { RoomCommand } from "../../../shared/commands";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import Select from "../../lib/studio/Select.svelte";
  import SelectContent from "../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../lib/studio/SelectValue.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import type { Translate } from "../../lib/translate";
  import DebateAgentPick from "./DebateAgentPick.svelte";
  import { DebateDraft, NO_JUDGE } from "./draft.svelte";
  import { threadAgents } from "./form";

  /**
   * "Liberar conversa" (docs/architecture.md, "Agent debate"): the goal, the agents that take part (the ones that
   * wrote in the thread are picked), the limits in messages and minutes, and an optional judge. It sends
   * `debate.open`; the thread's bar (DebateBar) shows it once the room has it.
   */
  let {
    open = $bindable(false),
    room,
    thread,
    agents,
    t,
    send,
  }: {
    open?: boolean;
    room: Room;
    thread: string;
    /** The room's agents by `a_` id (the roster). */
    agents: RefAgents;
    t: Translate;
    /** The command; null when it went, else the refusal's text. */
    send: (command: RoomCommand) => Promise<string | null>;
  } = $props();
  const draft = new DebateDraft();
  let field = $state.raw<HTMLTextAreaElement | null>(null);
  const ids = $derived(Object.keys(agents));
  const tag = (id: string) => `@${agents[id]?.full ?? agents[id]?.name ?? id}`;
  const judges = () => [
    { value: NO_JUDGE, label: t("Sem juiz") },
    ...ids.map((id) => ({ value: id, label: tag(id) })),
  ];
  const startWithThreadAgents = () =>
    draft.reset(threadAgents(room, thread).filter((id) => ids.includes(id)));
  $effect.pre(() => {
    if (open) untrack(startWithThreadAgents);
  });
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (await draft.send(thread, send)) open = false;
  }
  const cancel = () => {
    open = false;
  };
</script>

<TitledDialog
  bind:open
  title={t("Liberar conversa")}
  description={t(
    "Os agents conversam entre si nesta thread até chegar ao objetivo, ou até um limite.",
  )}
  closeLabel={t("Fechar")}
  initialFocus={() => field}
>
  <form data-debate-form class="flex flex-col gap-4" onsubmit={submit}>
    <div class="flex flex-col gap-1.5">
      <Label for="debate-goal">{t("Objetivo")}</Label>
      <Textarea
        id="debate-goal"
        bind:ref={field}
        bind:value={draft.goal}
        data-debate-goal
        maxlength={DEBATE_GOAL_MAX}
        placeholder={t("O que os agents precisam decidir?")}
        required
      />
    </div>
    <fieldset class="m-0 flex flex-col gap-2 border-0 p-0">
      <legend class="mb-1.5 text-sm font-medium">{t("Agents")}</legend>
      {#each ids as id (id)}<DebateAgentPick
          {id}
          label={tag(id)}
          checked={draft.picked.includes(id)}
          ontoggle={draft.toggle}
        />{:else}<p class="m-0 text-sm text-muted-foreground">
          {t("Nenhum agent nesta sala.")}
        </p>{/each}
      {#if ids.length && draft.picked.length < 2}<p
          class="m-0 text-xs text-muted-foreground"
        >
          {t("Escolha pelo menos 2 agents.")}
        </p>{/if}
    </fieldset>
    <div class="grid grid-cols-2 gap-3">
      <div class="flex flex-col gap-1.5">
        <Label for="debate-messages">{t("Mensagens")}</Label>
        <Input
          id="debate-messages"
          bind:value={draft.messages}
          data-debate-messages
          inputmode="numeric"
          autocomplete="off"
        />
      </div>
      <div class="flex flex-col gap-1.5">
        <Label for="debate-minutes">{t("Minutos")}</Label>
        <Input
          id="debate-minutes"
          bind:value={draft.minutes}
          data-debate-minutes
          inputmode="numeric"
          autocomplete="off"
        />
      </div>
    </div>
    <div class="flex flex-col gap-1.5">
      <Label for="debate-judge">{t("Juiz (opcional)")}</Label>
      <Select items={judges()} bind:value={draft.judge}>
        <SelectTrigger id="debate-judge" class="w-full" data-debate-judge>
          <SelectValue />
        </SelectTrigger>
        <SelectContent class="font-sans">
          {#each judges() as item (item.value)}<SelectItem
              value={item.value}
              label={item.label}>{item.label}</SelectItem
            >{/each}
        </SelectContent>
      </Select>
      <p class="m-0 text-xs text-muted-foreground">
        {t("O juiz pode encerrar a conversa e escreve a conclusão no Doc.")}
      </p>
    </div>
    {#if draft.error}<p role="alert" class="m-0 text-sm text-destructive-text">
        {draft.error}
      </p>{/if}
    <div class="flex flex-wrap justify-end gap-2">
      <Button variant="outline" onclick={cancel}>{t("Cancelar")}</Button><Button
        type="submit"
        data-debate-submit
        disabled={!draft.ready() || draft.sending}
        aria-busy={draft.sending || undefined}
        >{#if draft.sending}<Spinner size="xs" />{/if}{t(
          "Liberar conversa",
        )}</Button
      >
    </div>
  </form>
</TitledDialog>
