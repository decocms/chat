<script lang="ts">
  import Progress from "../../../lib/studio/Progress.svelte";
  import type { CallSession } from "../session";
  import type { Translate } from "../../../lib/translate";

  /** My microphone's level now: it moves when I speak (muted: it stays empty). */
  let { call, t }: { call: CallSession; t: Translate } = $props();
  const level = $derived(call.micLevel);
</script>

<Progress
  data-call-mic-level
  value={$level}
  aria-label={t("Nível do microfone")}
  class="mx-2 mb-1 w-auto"
/>
