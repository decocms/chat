<script lang="ts">
  import type { BroadcastPreviewResult } from "../../../shared/schemas";
  import Button from "../../lib/studio/Button.svelte";
  import { excludedLabel, type Copy } from "./model";

  /** A person who is left out, with why; "Desfazer" for one you took out. */
  let {
    person,
    onrestore,
    t,
  }: {
    person: BroadcastPreviewResult["excluded"][number];
    onrestore: (email: string) => void;
    t: Copy;
  } = $props();
  const restore = () => onrestore(person.email);
</script>

<li class="flex items-center gap-2">
  <span class="min-w-0 flex-1 truncate"
    >{person.name || person.email} · {excludedLabel(person.reason, t)}</span
  >{#if person.reason === "removed"}<Button
      variant="ghost"
      size="xs"
      data-broadcast-restore={person.email}
      onclick={restore}>{t("Desfazer")}</Button
    >{/if}
</li>
