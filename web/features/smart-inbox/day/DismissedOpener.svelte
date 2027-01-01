<script lang="ts">
  import type { Translate } from "../../../lib/translate";
  import type { Dismissed } from "./dismissed.svelte";
  import ListOpener from "./ListOpener.svelte";
  /** "N dispensadas · ver". */
  let { dismissed, t }: { dismissed: Dismissed; t: Translate } = $props();
  const label = () => {
    const n = dismissed.rows.length;
    return n === 1
      ? t("1 dispensada · ver")
      : t("{n} dispensadas · ver", { n });
  };
</script>

{#if dismissed.offered}<ListOpener
    icon="eye-off"
    data-brief-dismissed-open=""
    onopen={dismissed.show}>{label()}</ListOpener
  >{/if}
