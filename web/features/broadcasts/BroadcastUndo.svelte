<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import type { Copy } from "./model";
  import type { BroadcastPeople } from "./people.svelte";
  import { dismissedText } from "./words";

  /** Who was just taken out of the count, with "Desfazer"; or why a person did not change. */
  let { people, t }: { people: BroadcastPeople; t: Copy } = $props();
  const undo = () =>
    people.undo && people.dismiss(people.undo.email, people.undo.name, true);
</script>

{#if people.undo}<p
    role="status"
    data-broadcast-dismissed={people.undo.email}
    class="m-0 flex flex-wrap items-center gap-x-2 rounded-control bg-muted/50 px-2 py-1.5 text-xs text-muted-foreground"
  >
    {dismissedText(people.undo.name, t)}<Button
      variant="link"
      size="xs"
      data-broadcast-dismiss-undo
      class="h-auto p-0"
      onclick={undo}>{t("Desfazer")}</Button
    >
  </p>{/if}
{#if people.rowError}<p role="alert" class="m-0 text-xs text-destructive-text">
    {people.rowError}
  </p>{/if}
