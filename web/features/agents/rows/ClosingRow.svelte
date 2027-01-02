<script lang="ts">
  import type { RoomAgentRemoving } from "../../../../shared/schemas";
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import Switch from "../../../lib/studio/Switch.svelte";
  import { KIND_NAME } from "../wizard";
  import AgentTile from "./AgentTile.svelte";
  import {
    computerName,
    rowText,
    STATUS_TONE,
    switchLabel,
    type RowLanguage,
  } from "./describe";
  import { ROW } from "./shape";
  /** Removed, its runner kills its processes: "encerrando…" until it reports so, then the row leaves. */
  let {
    row,
    leaving,
    lang,
  }: { row: RoomAgentRemoving; leaving: boolean; lang: RowLanguage } = $props();
  const whyItStays = () =>
    rowText(lang, "stopKillDetail", {
      agent: `@${row.name}`,
      machine: computerName(lang, row.machine_name),
    });
</script>

<div
  data-agent-row-wrap={row.id}
  data-agent-closing={row.id}
  data-leaving={leaving || undefined}
  data-agent-kill-failed={row.error ? row.id : undefined}
  aria-busy={!row.error}
  class={cn(
    "grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
    leaving
      ? "pointer-events-none grid-rows-[0fr] opacity-0"
      : "grid-rows-[1fr] opacity-100",
  )}
>
  <div class="min-h-0 overflow-hidden">
    <div
      data-agent={row.id}
      class="flex min-w-0 items-center gap-1 rounded-lg pr-1 pl-1.5"
    >
      <div class={cn(ROW, "text-muted-foreground")}>
        <AgentTile kind={row.kind} tone={row.error ? "bad" : "wait"} dim /><span
          class="grid min-w-0 flex-1"
          ><span class="truncate text-sm font-medium">@{row.name}</span><span
            class="flex min-w-0 items-center gap-1 truncate text-xs text-muted-foreground"
            >{#if !row.error}<Spinner size="2xs" />{/if}<span
              data-agent-closing-label
              class={STATUS_TONE[row.error ? "bad" : "wait"]}
              >{rowText(lang, row.error ? "stopKill" : "rowClosing")}</span
            ><span class="truncate"
              >· {KIND_NAME[row.kind]} · {computerName(
                lang,
                row.machine_name,
              )}</span
            ></span
          ></span
        >
      </div>
      <IconButton
        variant="ghost"
        size="icon-sm"
        label={`${rowText(lang, "agentRemove")} @${row.name}`}
        data-agent-remove={row.id}
        disabled><Icon icon="trash-01" /></IconButton
      >
      <Switch
        checked={false}
        disabled
        aria-label={switchLabel(lang, row.name)}
      />
    </div>
    {#if row.error}<div
        data-agent-kill-error={row.id}
        role="alert"
        class="mx-1.5 mb-1 flex min-w-0 items-center gap-2 rounded-lg bg-muted py-1.5 pr-1.5 pl-2.5 text-xs text-foreground"
      >
        <Icon
          icon="alert-circle"
          class="size-3.5 shrink-0 text-destructive-text"
        /><span class="min-w-0 flex-1 break-words">{whyItStays()}</span>
      </div>{/if}
  </div>
</div>
