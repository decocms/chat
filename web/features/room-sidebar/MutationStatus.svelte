<script lang="ts">
  import { untrack } from "svelte";
  import type { RoomMutations } from "./session";
  import { failureText } from "../snackbar/model";
  import InlineFailure from "../../lib/components/InlineFailure.svelte";
  /** A refused change's error: the change itself already rolled back (optimistic/index.ts). Never the server's text
   *  (the warnings standard, features/snackbar/errors.ts): a known reason, "too many" or "Não deu para salvar a
   *  mudança."; the reason's code goes to the console. */
  let { owner, t }: { owner: RoomMutations; t: (text: string) => string } =
    $props();
  const status = untrack(() => owner.state);
</script>

{#if $status.phase === "error"}<InlineFailure
    text={t(failureText($status.error, "Não deu para salvar a mudança."))}
  />{/if}
