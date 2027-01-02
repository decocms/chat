<script lang="ts">
  import { untrack, type ComponentProps } from "svelte";
  import type DocumentApp from "./DocumentApp.svelte";
  import { documentAppKey } from "./appMarkers";
  import { createDeferredModule } from "../deferred-view/module";
  import DeferredViewStatus from "../deferred-view/DeferredViewStatus.svelte";
  let props: ComponentProps<typeof DocumentApp> = $props();
  let active = true;
  const owns = untrack(() => props.current);
  const markerKey = untrack(() => documentAppKey(props.marker));
  const loader = createDeferredModule(
    () => import("./DocumentApp.svelte").then((module) => module.default),
    { current: () => active && owns(markerKey) },
  );
  const view = loader.state;
  loader.ensure();
  const stop = () => {
    active = false;
    loader.dispose();
  };
  $effect(() => stop);
</script>

{#if view.current.component}{@const App = view.current.component}<App
    {...props}
  />{:else}<DeferredViewStatus
    phase={view.current.phase}
    label={props.marker.tool}
    current={() => active && owns(markerKey)}
    lang={props.props.lang === "en" ? "en" : "pt"}
    retry={() => loader.retry()}
  />{/if}
