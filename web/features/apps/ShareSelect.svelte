<script lang="ts">
  // "Privado / Público" in a room app's top bar (web/features/apps/share.ts): the state of your public link to it.
  // Público makes and copies the link; Privado turns it off, and the link then shows "Ops, nada aqui ainda".
  import type { ShareResult } from "../../../shared/schemas";
  import type { AppShare } from "./share";
  import Select from "../../lib/studio/Select.svelte";
  import SelectTrigger from "../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../lib/studio/SelectValue.svelte";
  import SelectContent from "../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../lib/studio/SelectItem.svelte";
  let {
    share,
    fileId,
    t,
  }: {
    share: AppShare;
    fileId: string;
    t: (text: string) => string;
  } = $props();
  let link = $state.raw<ShareResult | null>(null),
    busy = $state(true);
  $effect(() => {
    const id = fileId;
    let live = true;
    busy = true;
    link = null;
    void share.state(id).then((found) => {
      if (!live) return;
      link = found;
      busy = false;
    });
    return () => {
      live = false;
    };
  });
  const items = $derived([
    { value: "private", label: t("Privado") },
    { value: "public", label: t("Público") },
  ]);
  async function set(next: string) {
    if (busy || (next === "public") === !!link) return;
    busy = true;
    if (next === "public") link = (await share.publish(fileId)) ?? link;
    else if (link && (await share.unpublish(link.token))) link = null;
    busy = false;
  }
</script>

<Select
  {items}
  disabled={busy}
  bind:value={() => (link ? "public" : "private"), (next) => void set(next)}
>
  <SelectTrigger
    size="sm"
    data-app-share
    aria-label={t("Quem vê este app")}
    class="h-8 w-auto gap-1 font-sans text-xs"
  >
    <SelectValue />
  </SelectTrigger>
  <SelectContent class="font-sans">
    {#each items as item (item.value)}<SelectItem
        value={item.value}
        label={item.label}>{item.label}</SelectItem
      >{/each}
  </SelectContent>
</Select>
