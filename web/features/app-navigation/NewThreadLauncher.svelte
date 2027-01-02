<script lang="ts">
  import type { RoomStateEvent } from "../../../shared/events";
  import type { AgentsResult, MeResult } from "../../../shared/schemas";
  import type { ChatBridge } from "../../app/chatTypes";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import SheetTitle from "../../lib/studio/SheetTitle.svelte";
  import type { ComposerUpload } from "../composer/types";
  import { createBoundRoom } from "./launcher/bound.svelte";
  import { createRoomChoice } from "./launcher/choice.svelte";
  import { focusField } from "./launcher/focus";
  import LauncherBody from "./launcher/LauncherBody.svelte";
  import { createThreadSend } from "./launcher/send.svelte";
  import type { RunRoomCommand } from "./newThread";
  import { newThreadTarget } from "./newThreadLauncher";

  /**
   * "Nova thread" (approved mock v2, Viktor, deco.chat b1e9be13fb69): a dialog in the middle of a computer's
   * screen, a bottom drawer on a phone (MOBILE_QUERY). From the Inbox (its + menu, ⌥⌘N) you pick the room; from a
   * room's + it is fixed. Enter opens the thread; ⌘Enter keeps you where you are, with "Thread criada em X · Abrir".
   * Esc closes; the drafts stay while the tab lives.
   */
  const props: {
    me: MeResult;
    t: ChatBridge["t"];
    locale: string;
    /** A phone's width: the drawer in place of the dialog. */
    phone: boolean;
    /** ⌘ is the modifier (a Mac), else Ctrl. */
    mac: boolean;
    /** The keys that open it, as this computer writes them (⌥⌘N). */
    shortcut: string;
    /** The room on screen, if any: the picker starts on it. */
    onScreen: string | null;
    /** A room's commands over the content API (the room is not open). */
    run: (room: string) => RunRoomCommand;
    /** A room's snapshot and agents over HTTP (newThreadRoom.ts). */
    readRoom: (room: string) => Promise<RoomStateEvent | null>;
    readAgents: (room: string) => Promise<AgentsResult>;
    /** A room's file upload (the composer's files). */
    upload: (room: string) => ComposerUpload;
    /** A thread made from the Inbox, beside the Inbox's list. */
    openThread: (room: string, thread: string) => void;
  } = $props();
  const choice = createRoomChoice(() => ({
    target: newThreadTarget.current,
    me: props.me,
    onScreen: props.onScreen,
  }));
  let host = $state.raw<HTMLElement | null>(null);
  const focusText = () => void focusField(() => host);
  const bound = createBoundRoom(() => ({
    target: newThreadTarget.current,
    room: choice.room,
    account: props.me.email,
    readRoom: props.readRoom,
    readAgents: props.readAgents,
    onready: focusText,
  }));
  const sending = createThreadSend(() => ({
    target: newThreadTarget.current,
    room: choice.room,
    title: choice.title,
    account: props.me.email,
    t: props.t,
    run: props.run,
    openThread: props.openThread,
  }));
  const closed = (next: boolean) => {
    if (next) return;
    choice.leave();
    newThreadTarget.set(null);
  };
  const startInText = (event: Event) => {
    event.preventDefault();
    focusText();
  };
</script>

{#snippet body()}<LauncherBody
    bind:host
    {choice}
    {bound}
    {sending}
    me={props.me}
    t={props.t}
    locale={props.locale}
    phone={props.phone}
    mac={props.mac}
    shortcut={props.shortcut}
    upload={props.upload}
    onfocus={focusText}
  />{/snippet}

{#if props.phone}
  <Drawer open={!!newThreadTarget.current} onOpenChange={closed}>
    <DrawerContent
      side="bottom"
      closeLabel={props.t("Fechar")}
      data-new-thread-launcher="drawer"
      class="gap-0 px-1 pt-1 font-sans"
      onOpenAutoFocus={startInText}
    >
      <SheetTitle class="sr-only">{props.t("Nova thread")}</SheetTitle>
      {@render body()}
    </DrawerContent>
  </Drawer>
{:else}
  <Dialog open={!!newThreadTarget.current} onOpenChange={closed}>
    <DialogContent
      data-new-thread-launcher="dialog"
      closeLabel={props.t("Fechar")}
      closeButtonClassName="hidden"
      class="gap-0 p-2 md:max-w-[720px]"
      onOpenAutoFocus={startInText}
    >
      <DialogTitle class="sr-only">{props.t("Nova thread")}</DialogTitle>
      {@render body()}
    </DialogContent>
  </Dialog>
{/if}
