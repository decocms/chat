<script lang="ts">
  import type { ChatProps } from "../../../app/chatTypes";
  import { welcomeLanding } from "../../welcome/landing";
  import WelcomeLanding from "../../welcome/WelcomeLanding.svelte";
  import type { Scene } from "./scene.svelte";
  import type { SceneView } from "./types";

  /** The welcome turned into this room (web/features/welcome/landing.ts): one dialog, "Sua sala está pronta", with your
   *  agent's call (or @chat's welcome) and who to bring in. Only for the visit that landed. */
  const {
    scene,
    view,
    chat,
  }: { scene: Scene; view: SceneView; chat: ChatProps | null } = $props();
  const landing = $derived(
    welcomeLanding.current?.room === scene.room.id
      ? welcomeLanding.current
      : null,
  );
  const name = $derived(
    (scene.kind.me?.name || scene.kind.me?.email || "").split(/\s+/)[0] ?? "",
  );
  // Its dialog says what "Começando a sala" said, so that banner is dismissed for good (stored per room), and closing the
  // dialog does not bring it back.
  const banner = $derived(landing && view.banners?.owner);
  $effect(() => {
    banner?.dismissBanner("start");
  });
  const link = () => `${location.origin}/b/${scene.room.id}`;
  const connect = () => scene.panel.pick("people");
  const writeDoc = async (text: string) => {
    const answer = await chat?.actions.request({ t: "doc", text });
    return !!answer?.ok;
  };
</script>

{#if landing && chat}<WelcomeLanding
    {landing}
    lang={scene.services.language}
    messages={chat.room.messages}
    {name}
    link={link()}
    room={view.sidebar.room}
    onconnect={connect}
    {writeDoc}
  />{/if}
