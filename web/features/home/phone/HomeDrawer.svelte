<script lang="ts">
  import type { Snippet } from "svelte";
  import { untrack } from "svelte";
  import type { MeResult } from "../../../../shared/schemas";
  import Drawer from "../../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../../lib/studio/DrawerContent.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import SheetTitle from "../../../lib/studio/SheetTitle.svelte";
  import type { Translate } from "../../../lib/translate";
  import { createNewMessage } from "../../app-navigation/message/newMessage.svelte";
  import NewMessagePanel from "../../app-navigation/message/NewMessagePanel.svelte";
  import { openNewThread } from "../../app-navigation/newThreadLauncher";
  import { openBroadcastComposer } from "../../broadcasts/composer";
  import { PILL_GROW } from "../../phone-bar/look";
  import type { HomeBridge } from "../types";
  import HomeDrawerPage from "./HomeDrawerPage.svelte";
  import { HomeLevel } from "./homeLevel.svelte";
  /** The drawer of the home's bar (PhoneHomeFoot). "Nova conversa" is one level in, with everything that the + of everybody
   *  else has (NewMessagePanel). */
  const props: {
    home: HomeBridge;
    me: MeResult;
    t: Translate;
    onsettings(): void;
    /** The first level is open. */
    page: { open: boolean };
    /** The bar, at the foot of the first level. */
    foot: Snippet;
  } = $props();
  const message = createNewMessage(() => ({
    me: props.me,
    onconnect: props.home.onconnect,
    ongroup: props.home.ongroup,
  }));
  const level = new HomeLevel(
    untrack(() => props.page),
    message,
  );
  const first = $derived(level.shown === "page");
  const newThread = () => openNewThread({ mode: "inbox" });
  const newRoom = () => props.home.onnew();
</script>

<Drawer open={level.open} onOpenChange={level.asked}
  ><DrawerContent
    side="bottom"
    grow={PILL_GROW}
    foot={first ? props.foot : undefined}
    surfaceClass={first ? "pb-15" : undefined}
    closeLabel={props.t("Fechar")}
    data-home-drawer={level.shown}
    class="overflow-y-auto px-3 pb-3 font-sans text-sm text-foreground"
  >
    <div
      class={[
        "flex flex-col [&_[data-add-to-group]]:size-11",
        first ? "gap-4" : "gap-2",
      ]}
      onclickcapture={level.guard}
    >
      {#if first}<HomeDrawerPage
          home={props.home}
          {level}
          t={props.t}
          onsettings={props.onsettings}
        />{:else}<div class="flex min-w-0 items-center gap-2">
          <IconButton
            label={props.t("Voltar")}
            size="icon"
            data-home-drawer-back
            class="-ml-2 size-11 shrink-0 rounded-full"
            onclick={level.back}
            ><Icon icon="arrow-left" size={20} /></IconButton
          ><SheetTitle class="min-w-0 flex-1 text-base leading-5 font-semibold"
            >{props.t("Nova conversa")}</SheetTitle
          >
        </div>
        <NewMessagePanel
          {message}
          me={props.me}
          lang={props.home.lang}
          sheet
          canGroup={!!props.home.ongroup}
          onthread={newThread}
          onroom={newRoom}
          onbroadcast={openBroadcastComposer}
          ondismiss={props.home.ondismiss}
        />{/if}
    </div></DrawerContent
  ></Drawer
>
