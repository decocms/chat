<script lang="ts">
  import { tick, untrack } from "svelte";
  import Count from "../../../lib/components/Count.svelte";
  import Snapshot from "../../../lib/components/Snapshot.svelte";
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { userCenterCount } from "../../user-center/count";
  import { PHONE_BUTTON } from "./look";
  import { pressed } from "./pressed";
  import type { HeaderSheet } from "./sheet.svelte";
  import type { RoomHeaderProps, Translate } from "./types";

  /** A phone's ←: it closes what is open over the chat, or leaves the thread or the room. */
  const {
    services,
    mobile,
    thread,
    sheet,
    layout,
    hidden,
    back,
    current,
    t,
  }: Pick<RoomHeaderProps, "layout" | "back" | "current"> & {
    services: RoomHeaderProps["presentation"]["services"];
    mobile: boolean;
    thread: string;
    sheet: HeaderSheet;
    hidden: boolean;
    t: Translate;
  } = $props();
  const personal = untrack(() => services.personal.state),
    pwa = untrack(() => services.pwa.state);
  // The user center's rows wait on the Chats list, not over the chat; ← shows how many (Gimenes, step 4).
  const count = $derived(
    mobile
      ? userCenterCount({
          update: personal.current.updateAvailable,
          pwa: $pwa,
          me: personal.current.me,
        })
      : 0,
  );
  const countLabel = $derived(
    count === 1
      ? t("1 aviso pra você")
      : t("{n} avisos pra você", { n: count }),
  );
  function label(from: string) {
    const does = sheet.searching
      ? t("Fechar busca")
      : sheet.closes
        ? t("Voltar para o chat")
        : from === "main"
          ? t("Suas salas")
          : t("Voltar para os threads da sala");
    return count && !sheet.searching ? `${does} · ${countLabel}` : does;
  }
  const leave = (from: string) => (event: Event) => {
    if (!pressed(event, current)) return;
    // The threads list is the room's page on a phone: ← leaves the room, as Back does (Gui, a7a426c0).
    if (!sheet.closes) return back(from);
    const { searching } = sheet;
    layout.closeSheet();
    // This button is now the room's ←: the focus goes back to what opened the search.
    if (searching)
      void tick().then(() =>
        sheet.searchButton?.focus({ preventScroll: true }),
      );
  };
</script>

{#key thread}<Snapshot value={thread}
    >{#snippet children(from)}<IconButton
        label={label(from)}
        tooltipSide="bottom"
        data-phone-back
        size="icon"
        class={cn(PHONE_BUTTON, hidden && "hidden")}
        onclick={leave(from)}
        ><Icon
          icon="arrow-left"
          size={mobile ? 20 : 18}
        />{#if count && !sheet.searching}<Count
            value={count}
            label={countLabel}
            class="pointer-events-none absolute -top-0.5 -right-1 ring-2 ring-background"
          />{/if}</IconButton
      >{/snippet}</Snapshot
  >{/key}
