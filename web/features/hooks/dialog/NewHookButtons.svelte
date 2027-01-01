<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { Translate } from "../../../lib/translate";

  /** "Novo webhook", and on the main thread "Novo webhook de threads": each post with a title opens a new thread. */
  let {
    rooms,
    creating,
    oncreate,
    t,
  }: {
    rooms: boolean;
    creating: boolean;
    oncreate: (scope?: "room") => void;
    t: Translate;
  } = $props();
  const createThread = () => oncreate();
  const createRoom = () => oncreate("room");
</script>

<div class="flex flex-wrap justify-end gap-2">
  {#if rooms}<Button
      variant="outline"
      data-hook-new-room
      disabled={creating}
      onclick={createRoom}
      ><Icon icon="plus" size={16} />{t("Novo webhook de threads")}</Button
    >{/if}
  <Button data-hook-new disabled={creating} onclick={createThread}
    >{#if creating}<Spinner size="xs" />{:else}<Icon
        icon="plus"
        size={16}
      />{/if}{t("Novo webhook")}</Button
  >
</div>
