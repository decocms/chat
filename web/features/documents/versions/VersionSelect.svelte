<script lang="ts" module>
  const LIVE = "live";
</script>

<script lang="ts">
  import Select from "../../../lib/studio/Select.svelte";
  import SelectContent from "../../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../../lib/studio/SelectTrigger.svelte";
  import type { DocumentProps } from "../types";
  import { docVersionList, docVersionOpen } from "../versions";
  import {
    openVersion,
    versionLines,
    versionNumber,
    versionsOf,
  } from "./words";
  /** Picks a version of the doc on screen (Gui #2666). Compact in the pane's header (Pamela: the doc's name came out
   *  cramped by "Atual (ao vivo)"): the trigger says only "Ao vivo" or "v3"; the list keeps each version's full line. */
  let { props, epic }: { props: DocumentProps; epic: string | null } = $props();
  const t = (key: string) => props.taskProps.vb.t(key);
  const list = $derived(versionsOf($docVersionList, epic ?? ""));
  const open = $derived(openVersion($docVersionOpen, epic ?? ""));
  const allLines = () => [
    { value: LIVE, label: t("Atual (ao vivo)") },
    ...versionLines(list, props.room, props.lang === "en"),
  ];
  const lines = $derived(allLines());
  const value = () => (open ? String(open.id) : LIVE);
  const title = () => lines.find((line) => line.value === value())?.label;
  const short = () => (open ? `v${versionNumber(list, open)}` : t("Ao vivo"));
  let trigger = $state.raw<HTMLElement | null>(null);
  const pick = (next: string) => {
    if (!trigger?.isConnected) return;
    if (next === LIVE) docVersionOpen.set(null);
    else props.send({ t: "doc.version", id: Number(next) });
  };
  const refresh = (opened: boolean) => {
    if (opened) props.send({ t: "doc.versions", epic });
  };
</script>

{#if list.length}<label
    data-doc-versions
    class="flex shrink-0 items-center text-sm"
    ><span class="sr-only">{t("Versões do doc")}</span>
    <Select items={lines} bind:value={value, pick} onOpenChange={refresh}>
      <SelectTrigger
        bind:ref={trigger}
        aria-label={t("Versões do doc")}
        size="xs"
        variant="filled"
        class="w-auto"
        title={title()}
      >
        <span data-slot="select-value">{short()}</span>
      </SelectTrigger>
      <SelectContent class="font-sans">
        {#each lines as line (line.value)}<SelectItem
            value={line.value}
            label={line.label}>{line.label}</SelectItem
          >{/each}
      </SelectContent>
    </Select>
  </label>{/if}
