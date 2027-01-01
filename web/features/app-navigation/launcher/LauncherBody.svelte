<script lang="ts">
  import { innerHeight } from "svelte/reactivity/window";
  import type { MeResult } from "../../../../shared/schemas";
  import type { ChatBridge } from "../../../app/chatTypes";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { ComposerUpload } from "../../composer/types";
  import type { BoundRoom } from "./bound.svelte";
  import type { RoomChoice } from "./choice.svelte";
  import { launcherKeys } from "./keys";
  import LauncherComposer from "./LauncherComposer.svelte";
  import LauncherHeader from "./LauncherHeader.svelte";
  import LauncherHints from "./LauncherHints.svelte";
  import type { ThreadSend } from "./send.svelte";
  /**
   * What is in the dialog of a computer and in the drawer of a phone. The composer is the room's own (ComposerForm),
   * bound to the picked room: the @ list (people, agents, #rooms), files, the + menu, emoji and dictation work as in the
   * room. The picker is at the header's right: the room on screen or the one you opened last, then search, Recentes
   * (⌘1…⌘9) and Outras salas; ⌘↑ / ⌘↓ step through the rooms without leaving the text, and the composer binds to each
   * room (one draft per room). The composer writes to the room's main; its send first makes the thread, then goes into
   * it (newThreadLauncher.ts threadRequest).
   */
  let {
    host = $bindable(),
    ...props
  }: {
    /** The element around the composer. */
    host: HTMLElement | null;
    choice: RoomChoice;
    bound: BoundRoom;
    sending: ThreadSend;
    me: MeResult;
    t: ChatBridge["t"];
    locale: string;
    phone: boolean;
    mac: boolean;
    shortcut: string;
    upload: (room: string) => ComposerUpload;
    /** Puts the cursor back in the text. */
    onfocus: () => void;
  } = $props();
  const mod = $derived(props.mac ? "⌘" : "Ctrl+");
  /** A computer's dialog sits in the middle of the screen; the @ list opens above it (over the scrim, never over its
   *  header) when the screen has room there for the list's 256 px, else under the field. */
  const suggestions = () =>
    !props.phone && (innerHeight.current ?? 900) >= 720 ? "panel" : "below";
  const pick = (room: string, key: string) => {
    props.choice.pick(room, key);
    props.sending.forget();
    props.onfocus();
  };
  const keys = (event: KeyboardEvent) =>
    launcherKeys(event, {
      mac: props.mac,
      mod,
      choice: props.choice,
      sending: props.sending,
      pick,
    });
  const sendOpens = () => props.sending.stayAfter(false);
</script>

<LauncherHeader
  choice={props.choice}
  shortcut={props.phone ? undefined : props.shortcut}
  {mod}
  t={props.t}
  onpick={pick}
  onclosed={props.onfocus}
/>
<!-- The room's composer, bound to the picked room: a new room mounts it again (its draft is that room's). -->
<div
  bind:this={host}
  data-new-thread-composer={props.bound.room?.room.id}
  class="min-h-14"
  onkeydowncapture={keys}
  onpointerdowncapture={sendOpens}
>
  {#if props.bound.room}{#key props.bound.room.room.id}<LauncherComposer
        bound={props.bound.room}
        me={props.me}
        sending={props.sending}
        upload={props.upload}
        locale={props.locale}
        suggestions={suggestions()}
        t={props.t}
      />{/key}{:else if props.bound.loading}<div
      class="flex h-14 items-center justify-center text-muted-foreground"
    >
      <Spinner size="xs" />
    </div>{:else if props.bound.unreadable}<p
      role="alert"
      class="m-0 flex h-14 items-center px-3 text-sm text-destructive-text"
    >
      {props.t("Não deu para abrir a sala.")}
    </p>{/if}
</div>
{#if props.sending.failed}<p
    role="alert"
    class="m-0 px-3 pb-1 text-xs text-destructive-text"
  >
    {props.t("Não deu para criar a thread.")}
  </p>{/if}
{#if !props.phone}<LauncherHints
    {mod}
    fixed={!!props.choice.fixed}
    t={props.t}
  />{/if}
