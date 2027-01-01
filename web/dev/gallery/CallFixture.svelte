<script lang="ts">
  import CallStage from "../../features/call/CallStage.svelte";
  import CallControls from "../../features/call/CallControls.svelte";
  import CallSidebarRow from "../../features/call/CallSidebarRow.svelte";
  import CallPanel from "../../features/call/CallPanel.svelte";
  import { callPage } from "./call";
  import { galleryPage } from "./fixture";
  // The call's stage with no SFU: a fake session whose state comes from the URL, for screenshots and design
  // review (`dev/gallery.html?probe=call&n=4&speaking=1&muted=2&share=1&cam=1&recording=1&chat=1&theme=dark&lang=en`). `stage=0`:
  // in the call with the stage closed (the sidebar's call panel opens it).
  const { params, t } = galleryPage();
  const { room, call, music, name, dispose } = callPage(params);
  $effect(() => dispose);
  let chatHidden = $state(params.get("chat") !== "1");
  let stageOpen = $state(params.get("stage") !== "0");
  let cameraOpen = $state(false);
  const phone = params.get("phone") === "1";
  const plain = (text: string) => text;
  const nobody = () => null;
  const openStage = () => {
    stageOpen = true;
  };
  const openCamera = () => {
    cameraOpen = true;
  };
  const toggleChat = () => {
    chatHidden = !chatHidden;
  };
</script>

<div
  data-call-fixture
  class="flex h-screen w-screen gap-3 bg-background p-3 font-sans text-foreground"
>
  {#if !phone}<aside
      class="flex w-64 shrink-0 flex-col gap-3 rounded-xl bg-sidebar p-2"
    >
      <div data-fixture-row>
        <CallSidebarRow {call} peers={room.call} avatar={nobody} {name} {t} />
      </div>
      <div data-fixture-top class="flex items-center gap-2">
        <CallControls
          {call}
          peers={room.call}
          {name}
          onopen={openStage}
          {t}
        /><CallControls {call} peers={[]} {name} onopen={openStage} t={plain} />
      </div>
      <div data-fixture-panel class="mt-auto">
        <CallPanel
          {call}
          title="Call · 25/11 14:30"
          onopen={openStage}
          oncamera={openCamera}
          {music}
          {t}
        />
      </div>
    </aside>{/if}
  <div class="flex min-w-0 flex-1 flex-col">
    <CallStage
      {room}
      {call}
      send={() => true}
      open={() => {}}
      avatar={nobody}
      fill={!phone}
      chatHidden={phone ? undefined : chatHidden}
      onchat={toggleChat}
      staged={stageOpen}
      bind:cameraOpen
      {music}
      {t}
    />
    {#if phone}<div class="flex-1 p-4 text-sm text-muted-foreground">
        Chat…
      </div>{/if}
  </div>
</div>
