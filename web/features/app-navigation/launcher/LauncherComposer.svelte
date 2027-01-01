<script lang="ts">
  import type { MeResult } from "../../../../shared/schemas";
  import type { ChatBridge } from "../../../app/chatTypes";
  import ComposerForm from "../../composer/ComposerForm.svelte";
  import type { ComposerUpload } from "../../composer/types";
  import { mentionColleagues, mentionRooms } from "../../room-scope/model";
  import { LAUNCHER_THREAD, launcherDrafts } from "../newThreadLauncher";
  import type { LauncherRoom } from "../newThreadRoom";
  import { launcherBridge } from "./bridge";
  import type { ThreadSend } from "./send.svelte";
  /** The room's own composer, bound to the picked room: its message makes the thread. */
  let {
    bound,
    me,
    sending,
    upload,
    locale,
    suggestions,
    t,
  }: {
    bound: LauncherRoom;
    me: MeResult;
    sending: ThreadSend;
    upload: (room: string) => ComposerUpload;
    locale: string;
    /** Where the @ list opens. */
    suggestions: "below" | "panel";
    t: ChatBridge["t"];
  } = $props();
  const bridge = $derived(launcherBridge(bound.room, me, t, locale));
  // The room is not on screen: a link in the text goes nowhere.
  const stayHere = () => {};
</script>

{#if sending.request}<ComposerForm
    room={bound.room}
    thread={LAUNCHER_THREAD}
    vb={bridge}
    drafts={launcherDrafts}
    request={sending.request}
    upload={upload(bound.room.id)}
    navigate={stayHere}
    agents={bound.agents}
    agentsByFull={bound.agentsByFull}
    rooms={mentionRooms(me.books)}
    colleagues={mentionColleagues(me)}
    placeholder={t("Escreva a primeira mensagem…")}
    onvoiceback={sending.voiceBack}
    {suggestions}
  />{/if}
