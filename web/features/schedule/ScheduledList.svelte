<script lang="ts">
  import { tick } from "svelte";
  import type { ScheduledItem } from "../../../shared/schedule";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import { upperFirst, whenText } from "./times";
  /** Your scheduled messages of this thread: the text (a press edits it), the time, "Enviar agora" and "Cancelar envio",
   *  which gives its place to "Cancelada · Desfazer" for a moment. */
  let {
    t,
    locale,
    now,
    items,
    undo,
    busy,
    problem = "",
    show = (text) => text,
    editing = $bindable(null),
    onsave,
    onretime,
    onsend,
    oncancel,
    onundo,
  }: {
    t: (text: string, vars?: Record<string, string | number>) => string;
    locale: string;
    now: number;
    items: readonly ScheduledItem[];
    undo: ScheduledItem | null;
    busy: ReadonlySet<string>;
    problem?: string;
    /** The text as people read it: a mention link is its @name. */
    show?: (text: string) => string;
    /** The one whose text is in the field. */
    editing?: string | null;
    onsave: (item: ScheduledItem, text: string) => Promise<boolean>;
    onretime: (item: ScheduledItem) => void;
    onsend: (item: ScheduledItem) => void;
    oncancel: (item: ScheduledItem) => Promise<boolean>;
    onundo: () => void;
  } = $props();
  let list = $state<HTMLElement | null>(null),
    field = $state<HTMLTextAreaElement | null>(null),
    text = $state("");
  // The cancelled one keeps its place in the list while it can come back.
  const rows = $derived.by(() => {
    const all = items.filter((item) => item.id !== undo?.id);
    if (!undo) return all;
    const gone = undo,
      at = all.findIndex(
        (item) =>
          item.state !== "failed" &&
          (gone.state === "failed" || item.at > gone.at),
      );
    return at < 0
      ? [...all, gone]
      : [...all.slice(0, at), gone, ...all.slice(at)];
  });
  async function edit(item: ScheduledItem) {
    editing = item.id;
    text = show(item.text);
    await tick();
    field?.focus();
    field?.setSelectionRange(text.length, text.length);
  }
  async function save(item: ScheduledItem) {
    if (!/\S/.test(text) || busy.has(item.id)) return;
    // As the chat's own edit: you edit what you see, and the room links the @names again when it sends.
    if (
      text !== show(item.text) &&
      !(await onsave(item, text.trim())) // raw-text: your own text, as you typed it
    )
      return;
    editing = null;
    await tick();
    list
      ?.querySelector<HTMLElement>(`[data-scheduled="${item.id}"] button`)
      ?.focus();
  }
  async function cancel(item: ScheduledItem) {
    if (!(await oncancel(item))) return;
    await tick();
    list?.querySelector<HTMLElement>("[data-scheduled-undo]")?.focus();
  }
  // Why, when "Enviar agora" cannot help.
  const why = (item: ScheduledItem) =>
    item.error === "thread_gone"
      ? t("a thread não existe mais")
      : item.error === "secret"
        ? t("parece ter um segredo")
        : "";
  const TEXT = "max-md:text-base max-md:leading-6";
</script>

{#if problem}<p
    role="alert"
    data-schedule-problem
    class="m-0 mb-3 text-destructive-text"
  >
    {problem}
  </p>{/if}
{#if !rows.length}<p class="m-0 text-muted-foreground">
    {t("Nada programado")}
  </p>{:else}<ul bind:this={list} class="m-0 flex list-none flex-col p-0">
    {#each rows as item (item.id)}<li
        data-scheduled={item.id}
        data-state={item.id === undo?.id ? "cancelled" : item.state}
        class="border-t border-border py-3 first:border-t-0 first:pt-0 last:pb-0"
      >
        {#if item.id === undo?.id}<div
            class="flex items-center justify-between text-muted-foreground"
          >
            <span>{t("Cancelada")}</span><Button
              variant="outline"
              data-scheduled-undo
              class="max-md:after:absolute max-md:after:-inset-y-1.5 max-md:after:inset-x-0 max-md:after:content-['']"
              onclick={onundo}>{t("Desfazer")}</Button
            >
          </div>{:else if editing === item.id}<Textarea
            bind:ref={field}
            bind:value={text}
            rows={2}
            aria-label={t("Texto da mensagem")}
            class={[TEXT, "max-h-60"].join(" ")}
            onkeydown={(event) => {
              if (
                event.key === "Enter" &&
                (event.metaKey || event.ctrlKey) &&
                !event.isComposing
              ) {
                event.preventDefault();
                void save(item);
              }
            }}
          />
          <div class="mt-2.5 flex items-center gap-1">
            <Button
              data-scheduled-save
              disabled={!/\S/.test(text) || busy.has(item.id)}
              onclick={() => void save(item)}>{t("Salvar")}</Button
            ><Button variant="ghost" onclick={() => (editing = null)}
              >{t("Cancelar")}</Button
            >
          </div>{:else}{#if item.state === "failed"}<p
              data-scheduled-failed
              class="m-0 mb-1 text-xs font-medium text-destructive-text"
            >
              {t("Não enviada")}{why(item) ? ` · ${why(item)}` : ""}
            </p>{/if}<button
            type="button"
            data-scheduled-edit
            title={t("Editar")}
            class={[
              "group flex w-full cursor-pointer items-start gap-2 rounded-md border-0 bg-transparent p-0 text-left text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2",
              TEXT,
            ]}
            onclick={() => void edit(item)}
            ><span
              class="line-clamp-3 min-w-0 flex-1 break-words whitespace-pre-wrap"
              >{show(item.text)}</span
            ><Icon
              icon="pencil-01"
              size={16}
              class="mt-0.5 shrink-0 text-muted-foreground group-hover:text-foreground"
            /></button
          >
          <div class="mt-2.5 flex flex-wrap items-center gap-1 tabular-nums">
            <Button
              variant="outline"
              data-scheduled-time
              aria-label={t("Mudar horário: {when}", {
                when: whenText(item.at, now, locale, t),
              })}
              disabled={busy.has(item.id)}
              onclick={() => onretime(item)}
              ><Icon
                icon="clock"
                class="text-muted-foreground"
              />{item.state === "failed"
                ? t("Mudar horário")
                : upperFirst(whenText(item.at, now, locale, t))}</Button
            ><Button
              variant="ghost"
              data-scheduled-send
              disabled={busy.has(item.id)}
              onclick={() => onsend(item)}>{t("Enviar agora")}</Button
            ><IconButton
              label={t("Cancelar envio")}
              size="icon"
              data-scheduled-cancel
              class="-mr-1.5 ml-auto text-muted-foreground max-md:size-11"
              disabled={busy.has(item.id)}
              onclick={() => void cancel(item)}
              ><Icon icon="trash-01" size={16} /></IconButton
            >
          </div>{/if}
      </li>{/each}
  </ul>{/if}
