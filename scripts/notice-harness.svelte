<script lang="ts">
  import type { Readable } from "svelte/store";
  import Notice from "../web/features/user-center/Notice.svelte";
  let { show }: { show: Readable<boolean> } = $props();
</script>

<Notice show={$show}><p data-notice-row>row</p></Notice>
