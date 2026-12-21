<script lang="ts">
  import { untrack } from "svelte";
  import type { RoomMutations } from "./session";
  import { failureText } from "../snackbar/model";
  /** A refused change's error: the change itself already rolled back (optimistic/index.ts). Never the server's text
   *  (the warnings standard, features/snackbar/model.ts): "too many" or "Não deu certo."; the reason goes to the
   *  console. */
  let { owner, t }: { owner: RoomMutations; t: (text: string) => string } =
    $props();
  const status = untrack(() => owner.state);
</script>

{#if $status.phase === "error"}<p
    role="alert"
    class="m-0 text-sm text-destructive"
  >
    {t(failureText($status.error))}
  </p>{/if}
