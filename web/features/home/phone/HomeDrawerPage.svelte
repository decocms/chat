<script lang="ts">
  import { openNewThread } from "../../app-navigation/newThreadLauncher";
  import SheetTitle from "../../../lib/studio/SheetTitle.svelte";
  import type { Translate } from "../../../lib/translate";
  import MapAction from "../../phone-bar/map/MapAction.svelte";
  import MapFilters from "../../phone-bar/map/MapFilters.svelte";
  import type { HomeBridge } from "../types";
  import type { HomeLevel } from "./homeLevel.svelte";
  import { TITLES } from "./PhoneHomeBar.svelte";
  /** What belongs to the home's list on screen: the filters of the Inbox, what you start there, and you. */
  const props: {
    home: HomeBridge;
    level: HomeLevel;
    t: Translate;
    onsettings(): void;
  } = $props();
  const { home, level, t } = $derived(props);
  const filters = $derived(home.pills?.now);
  const newThread = () => level.leave(() => openNewThread({ mode: "inbox" }));
  const newRoom = () => level.leave(home.onnew);
  const settings = () => level.leave(props.onsettings);
</script>

<SheetTitle class="px-1 text-base leading-5 font-semibold"
  >{t(TITLES[home.smartTab ?? "threads"])}</SheetTitle
>
{#if filters}<MapFilters
    {t}
    {filters}
    label={t("Lista da barra lateral")}
    onpicked={level.close}
  />{/if}
<div class="flex flex-col">
  {#if home.smartTab === "rooms"}<MapAction
      id="room"
      label={t("Nova sala")}
      icon="plus"
      onclick={newRoom}
    />{/if}
  <MapAction
    id="new"
    label={t("Nova conversa")}
    icon="pencil-01"
    onclick={level.start}
  />
  {#if home.smartTab === "threads"}<MapAction
      id="thread"
      label={t("Nova thread")}
      icon="layers-two-01"
      onclick={newThread}
    />{/if}
  <MapAction
    id="settings"
    label={t("Configurações")}
    icon="settings-01"
    onclick={settings}
  />
</div>
