<script lang="ts">
  import PhoneBar from "../../app-navigation/PhoneBar.svelte";
  import PhoneBarItem from "../../app-navigation/PhoneBarItem.svelte";
  import { COMPOSER_BOX, COMPOSER_REST } from "../../composer/shape";
  import SlotRow from "../../composer/SlotRow.svelte";
  import { paneIcons, paneLabel } from "../../documents/paneIcons";
  import { PHONE_THREAD_BAR_SPACE } from "../shape";
  import SkeletonComposer from "./SkeletonComposer.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** Under the chat: the composer, alone at the bottom on phones, and a phone's foot bar. */
  let {
    view,
    panel,
  }: {
    view: RoomSkeletonView;
    /** The threads list is in the chat's place. */
    panel: boolean;
  } = $props();
</script>

{#if !view.channel && !panel}<SkeletonComposer {view} />{/if}
{#if view.barOn && view.waitingRow}<!-- The composer at rest (ComposerForm): only what waits for you, over the bar. -->
  <div class={[COMPOSER_REST, "md:hidden"]}>
    <div
      data-chat-box
      data-chat-box-skeleton
      class={["flex flex-col text-muted-foreground", COMPOSER_BOX]}
    >
      <div data-composer-slot class="font-sans text-sm text-foreground">
        <SlotRow row={view.waitingRow} />
      </div>
    </div>
  </div>{/if}
<!-- A phone with the foot bar: the room's place for it, and the bar (RoomHeader) with its items. -->
{#if view.phoneFoot}{#if !panel}<div
      class={["md:hidden", PHONE_THREAD_BAR_SPACE]}
    ></div>{/if}
  <PhoneBar aria-hidden="true" inert
    ><PhoneBarItem
      label={view.t("Inbox")}
      icon="cube"
      vivid
      t={view.t}
    />{#if view.phoneThreads}<PhoneBarItem
        label={view.t("Threads")}
        icon="layers-two-01"
        active={panel}
        t={view.t}
      />{/if}<PhoneBarItem
      label={view.t("Chat")}
      icon="message-dots-square"
      active={!panel}
      t={view.t}
    /><PhoneBarItem
      label={paneLabel("doc", view.lang === "en")}
      icon={paneIcons.doc}
      t={view.t}
    /><PhoneBarItem
      label={view.t("Mais")}
      icon="dots-horizontal"
      t={view.t}
    /></PhoneBar
  >{/if}
