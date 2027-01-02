<script lang="ts">
  import { untrack } from "svelte";
  import type { Shell } from "./shell.svelte";
  const props: { shell: Shell } = $props();
  const shell = untrack(() => props.shell),
    page = shell.pages.home.state;
  const Home = $derived(page.current.component);
</script>

<!-- A phone's home: drawn at `/`, and kept under the page that it opened (KeptHome). -->
{#if Home}<div
    data-home-kept={shell.place.phoneHome ? undefined : ""}
    class={shell.place.phoneHome ? "contents" : "hidden"}
  >
    <Home {...shell.home} />
  </div>{/if}
