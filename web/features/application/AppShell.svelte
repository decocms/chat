<script lang="ts">
  import { untrack } from "svelte";
  import { get } from "svelte/store";
  import { watchKeyboard } from "../app-navigation/keyboard";
  import { newThreadTarget } from "../app-navigation/newThreadLauncher";
  import { holdMusic } from "../call/holdMusic";
  import { callHub } from "../call/hub";
  import type { ComposerDrafts } from "../composer/drafts";
  import type { BrowserApplicationServices } from "./browser";
  import { listenToPage } from "./shell/listen";
  import type { RoomSnippet } from "./shell/roomSnippet";
  import { Shell } from "./shell/shell.svelte";
  import ShellFrame from "./shell/ShellFrame.svelte";
  import { createApplicationShellEffects } from "./shellBrowser";
  import type { ApplicationShellEffects } from "./shellTypes";
  const props: {
    services: BrowserApplicationServices;
    roomSnippet: RoomSnippet;
    effects?: ApplicationShellEffects;
    /** The rooms' composer drafts (roomResources.ts): Conversas marks a thread with an unsent draft, as a room does. */
    drafts?: ComposerDrafts;
  } = $props();
  const services = untrack(() => props.services),
    effects = untrack(
      () => props.effects ?? createApplicationShellEffects(window, document),
    ),
    { phoneBar, state: application } = services,
    room = services.rootRoom.state;
  // The hold music follows the app's call from the start, like the call itself.
  holdMusic();
  const shell: Shell = new Shell(services, effects, callHub().setMe, {
    app: () => $application,
    room: () => $room.room,
    inbox: () => $inbox,
    welcome: () => $welcome ?? undefined,
    pill: () => $phoneBar,
  });
  const inbox = shell.inbox.state;
  const welcome = $derived(shell.welcome.session?.state ?? null);
  // The phone's keyboard, `data-keyboard` on <html>: the foot bar hides on it, not on the composer's focus (msg 3238).
  $effect(() => untrack(watchKeyboard));
  const listen = () =>
    listenToPage(services, effects, {
      current: shell.current,
      theme: shell.readTheme,
      launching: () => !!get(newThreadTarget),
    });
  $effect(() => untrack(listen));
  $effect(() => shell.dispose);
</script>

<ShellFrame {shell} room={props.roomSnippet} drafts={props.drafts} />
