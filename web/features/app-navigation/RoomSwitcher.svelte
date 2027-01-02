<script lang="ts">
  import type { MeResult } from "../../../shared/schemas";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import SheetTitle from "../../lib/studio/SheetTitle.svelte";
  import { roomsOnly, switcherDms, type RoomTarget } from "../home/model";
  import type { AppNavigationSession } from "./controller";
  import { homeText, type HomeLanguage } from "../home/copy";
  import RoomList from "./RoomList.svelte";
  /**
   * The phone's room switcher: a sheet from the top with Home and every room,
   * each drawn with the same RoomAvatar as the desktop rail. Controlled: the
   * caller owns `open`.
   */
  let {
    open = $bindable(false),
    controller,
    me,
    lang,
  }: {
    open?: boolean;
    controller: AppNavigationSession;
    me: MeResult;
    lang: HomeLanguage;
  } = $props();
  const {
    personal: { state: personal, facts },
    state: nav,
  } = $derived(controller);
  let sheet = $state.raw<HTMLElement | null>(null);
  const focusSheet = (event: Event) => {
    // Focus the sheet, not the first row: no ring on open, Tab still walks the rows.
    event.preventDefault();
    sheet?.focus();
  };
  const home = () => {
    open = false;
    controller.callbacks.home();
  };
  const navigate = (target: RoomTarget) => {
    open = false;
    controller.callbacks.navigate(target);
  };
</script>

<Drawer bind:open>
  <DrawerContent
    side="top"
    closeLabel={homeText(lang, "close")}
    bind:ref={sheet}
    onOpenAutoFocus={focusSheet}
    tabindex={-1}
    data-view="room-switcher"
    class="gap-2 overflow-y-auto px-3 pt-3 font-sans text-sm"
  >
    <SheetTitle class="sr-only">{homeText(lang, "switchRoom")}</SheetTitle>
    <RoomList
      rooms={roomsOnly(me.books)}
      dms={switcherDms(me)}
      facts={facts.current}
      now={personal.current.now}
      current={nav.current.roomId}
      {lang}
      onhome={home}
      onnavigate={navigate}
    />
  </DrawerContent>
</Drawer>
