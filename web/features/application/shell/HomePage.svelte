<script lang="ts">
  import { untrack } from "svelte";
  import DeferredRouteStatus from "../../deferred-view/DeferredRouteStatus.svelte";
  import HomeSkeleton from "../../home/HomeSkeleton.svelte";
  import type { Shell } from "./shell.svelte";
  const props: { shell: Shell } = $props();
  const shell = untrack(() => props.shell),
    page = shell.pages.home.state;
  const Home = $derived(page.current.component);
  const retry = () => void shell.pages.home.retry();
</script>

{#if shell.keptHome.kept && Home}<!-- KeptHomePage draws it. -->{:else if Home}<Home
    {...shell.home}
  />{:else if page.current.phase !== "error"}<HomeSkeleton
    page
    pill={shell.home.pill}
    label={shell.lang === "en" ? "Loading…" : "Carregando…"}
    lang={shell.lang}
  />{:else}<DeferredRouteStatus
    phase={page.current.phase}
    lang={shell.services.language}
    label={shell.lang === "en" ? "Your rooms" : "Suas salas"}
    {retry}
    current={shell.current}
  />{/if}
