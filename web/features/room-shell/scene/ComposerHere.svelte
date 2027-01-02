<script lang="ts">
  import Composer from "../../composer/Composer.svelte";
  import type { ComposerProps } from "../../composer/types";
  import ForwardBar from "../../forward/ForwardBar.svelte";
  import {
    copyForward,
    forwardPicking,
    stopForward,
  } from "../../forward/selection";
  import { PILL_LINE } from "../../phone-bar/look";
  import PhoneRoomTabs from "../../phone-bar/PhoneRoomTabs.svelte";
  import SmartComposer from "../../smart-inbox/SmartComposer.svelte";
  import ArchivedComposer from "./ArchivedComposer.svelte";
  import type { Scene } from "./scene.svelte";
  import type { SceneView } from "./types";

  /** The composer's place: the field, or what this room has there. */
  const {
    scene,
    view,
    composer,
  }: { scene: Scene; view: SceneView; composer: ComposerProps } = $props();
  const writing = $derived(scene.writing);
  const t = $derived(scene.services.t);
  const pickPlace = () => forwardPicking.set(true);
  const copyPicked = () => {
    const forward = view.chat?.actions.forward;
    return forward ? copyForward(forward) : Promise.resolve(false);
  };
  const smartWrites = (on: boolean) => {
    writing.smartWrites = on;
  };
  /** In a conversation, one line says why there is no field. */
  const readOnly = () => {
    if (!writing.talk || scene.archive.on || scene.kind.channel) return false;
    const { hidden, room } = composer;
    return !hidden && !room.members.includes(room.me);
  };
  const offer = () => scene.services.pwa.offerOnSend();
  const rest = $derived(
    writing.rest && writing.tabsPage === "chat" && writing.field === "docked"
      ? { ...writing.rest, tabs: joinedRoomTabs }
      : writing.rest,
  );
</script>

{#snippet joinedRoomTabs()}<PhoneRoomTabs
    {t}
    active="chat"
    joined
    onpick={scene.pickRoomTab}
  />{/snippet}
{#snippet field(placeholder: string | undefined)}<Composer
    {...composer}
    {placeholder}
    {rest}
    covered={writing.covered}
    hidden={composer.hidden || writing.forwarding}
    onsend={offer}
    scheduling
  />{/snippet}
{#if writing.forwarding}<ForwardBar
    count={writing.picked}
    vb={composer.vb}
    oncancel={stopForward}
    onforward={pickPlace}
    oncopy={copyPicked}
  />{:else if readOnly()}<p data-phone-read-only class={PILL_LINE}>
    {t("Só quem está na sala escreve aqui.")}
  </p>{/if}{#if scene.kind.channel}{#if !writing.forwarding}<p
      data-receive-only
      class={writing.talk
        ? PILL_LINE
        : "px-4 py-3 text-center text-sm text-muted-foreground"}
    >
      {t("Esta conversa é só para receber.")}
    </p>{/if}{:else if scene.archive.on}{#if !writing.forwarding}<ArchivedComposer
      archive={scene.archive}
      covered={writing.covered}
      {t}
    />{/if}{:else if scene.kind.smart && view.trigger}<SmartComposer
    owner={view.trigger.owner}
    origin={view.trigger.origin ?? ""}
    lang={scene.kind.lang}
    phone={scene.phone}
    ago={view.sidebar.vb.ago}
    {t}
    covered={writing.covered}
    onwrites={smartWrites}
    composer={field}
  />{:else}{@render field(writing.paneTarget)}{/if}
