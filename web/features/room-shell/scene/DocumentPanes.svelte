<script lang="ts">
  import { untrack } from "svelte";
  import DocumentPanel from "../../documents/DocumentPanel.svelte";
  import SmartUsage from "../../smart-inbox/SmartUsage.svelte";
  import DeferredPane from "./DeferredPane.svelte";
  import { VIEW_LABEL } from "./look";
  import Pane from "./Pane.svelte";
  import type { Scene } from "./scene.svelte";
  import SearchPane from "./SearchPane.svelte";
  import TeamPane from "./TeamPane.svelte";
  import type { SceneView } from "./types";

  /** The room's panes: beside the chat on a computer, over it on a phone. */
  const { scene, view }: { scene: Scene; view: SceneView } = $props();
  const { owner, views, current } = untrack(() => scene.room);
  const open = $derived(scene.read.layout.pane);
  const lang = $derived(scene.kind.lang);
  const doc = () => view.document;
  /** The doc "Hoje" (approved mock v5): the week's usage on a computer, then the doc the agent keeps. No "Precisa de você"
   *  here: chat's summary in the chat has it (Pamela, 2026-12-17, "Tira os repetidos"). */
  const today = () =>
    scene.kind.smart && view.header.thread === "main" && !scene.phone;
</script>

<!-- Decisões inside the Doc pane (chat-desktop #156): DocumentPanel draws it in place of the doc. -->
{#snippet decisions()}<DeferredPane
    view={views.decisions}
    label={VIEW_LABEL.decisions}
    {lang}
    {current}
    >{#snippet children(Decisions)}<Decisions
        {...view.decisions}
      />{/snippet}</DeferredPane
  >{/snippet}
<Pane name="doc" {open} onmount={owner.attachAttention}>
  {#if today() && view.trigger}<div
      data-smart-today
      class="flex max-h-[55%] shrink-0 flex-col gap-4 overflow-y-auto border-b border-border p-4"
    >
      <SmartUsage
        owner={view.trigger.owner}
        {lang}
        onopen={scene.dialogs.openUsage}
      />
    </div>{/if}
  <DocumentPanel {...doc()} {decisions} />
</Pane>
<Pane name="view" {open}>
  <DeferredPane view={views.side} label={VIEW_LABEL.side} {lang} {current}
    >{#snippet children(SideFilePanel)}<SideFilePanel
        {...view.sideFile}
      />{/snippet}</DeferredPane
  >
</Pane>
<Pane name="files" {open} onmount={owner.attachFiles}>
  <DeferredPane view={views.files} label={VIEW_LABEL.files} {lang} {current}
    >{#snippet children(Files)}<Files {...view.files} />{/snippet}</DeferredPane
  >
</Pane>
<Pane name="apps" {open}>
  <DeferredPane view={views.apps} label={VIEW_LABEL.apps} {lang} {current}
    >{#snippet children(AppsPanel)}<AppsPanel
        props={view.apps}
      />{/snippet}</DeferredPane
  >
</Pane>
<Pane name="reminders" {open}>
  <DeferredPane
    view={views.reminders}
    label={VIEW_LABEL.reminders}
    {lang}
    {current}
    >{#snippet children(Reminders)}<Reminders
        {...view.reminders}
      />{/snippet}</DeferredPane
  >
</Pane>
{#if open === "people"}<TeamPane {scene} {view} />{/if}
{#if open === "search"}<SearchPane {scene} {view} />{/if}
