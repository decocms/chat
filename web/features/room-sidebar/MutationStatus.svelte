<script lang="ts">
  import { untrack } from "svelte";
  import type { RoomMutations } from "./session";
  /** A refused change's error: the change itself already rolled back (optimistic/index.ts). */
  let { owner, t }: { owner: RoomMutations; t: (text: string) => string } =
    $props();
  const status = untrack(() => owner.state);
</script>

{#if $status.phase === "error"}<p
    role="alert"
    class="m-0 text-sm text-destructive"
  >
    {t("Não deu pra enviar agora. Tente de novo.")}
    {$status.error}
  </p>{/if}
