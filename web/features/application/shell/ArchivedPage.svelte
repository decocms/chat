<script lang="ts">
  import { untrack } from "svelte";
  import DeferredRouteStatus from "../../deferred-view/DeferredRouteStatus.svelte";
  import type { Shell } from "./shell.svelte";
  const props: { shell: Shell } = $props();
  const shell = untrack(() => props.shell),
    page = shell.pages.archived.state;
  const Archived = $derived(page.current.component);
  const retry = () => void shell.pages.archived.retry();
</script>

{#if Archived}<Archived {...shell.home} />{:else}<DeferredRouteStatus
    phase={page.current.phase}
    lang={shell.services.language}
    label={shell.lang === "en" ? "Archived rooms" : "Salas arquivadas"}
    {retry}
    current={shell.current}
  />{/if}
