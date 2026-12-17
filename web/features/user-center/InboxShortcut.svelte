<script lang="ts">
  // In the user center of a room, a DM or the home (not in the smart Inbox): your agents' questions as one quiet line,
  // "2 precisam de você · Abrir Inbox", that opens the smart Inbox. Its summary is the one place to act on them
  // (Pamela, 2026-12-17); this line does not answer anything itself. It replaced AskRow, whose inline answers
  // duplicated the Inbox. The question also stays in its own room, in the composer.
  import type { z } from "zod";
  import type { MeWait } from "../../../shared/schemas";
  import Icon from "../../lib/studio/Icon.svelte";
  import { createApplicationCopy } from "../application/copy";
  import { agentAsks } from "./asks";
  import Notice from "./Notice.svelte";

  let {
    waits,
    lang,
    onopen,
  }: {
    waits: readonly z.infer<typeof MeWait>[] | undefined;
    lang: "pt" | "en";
    /** Opens the smart Inbox. */
    onopen: () => void;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const n = $derived(agentAsks(waits).length);
</script>

<Notice show={n > 0}>
  <button
    type="button"
    data-inbox-shortcut={n}
    class="flex h-9 w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-xs text-muted-foreground hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    onclick={() => onopen()}
    ><span class="size-1.5 shrink-0 rounded-full bg-destructive"></span><span
      class="min-w-0 truncate"
      >{n === 1
        ? t("{n} precisa de você", { n: 1 })
        : t("{n} precisam de você", { n })}</span
    ><span aria-hidden="true">·</span><span
      class="shrink-0 font-medium text-foreground">{t("Abrir Inbox")}</span
    ><Icon icon="arrow-right" size={12} class="shrink-0" /></button
  >
</Notice>
