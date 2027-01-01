<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  /** "Conectar depois" from the first second of the wait (Pamela, thread 84a670d1): the onboarding goes on and the AI
   *  you picked stays picked. */
  let { label, onskip }: { label: string; onskip: () => void } = $props();
</script>

<Button variant="secondary" class="mt-3" data-welcome-later onclick={onskip}
  >{label}</Button
>
