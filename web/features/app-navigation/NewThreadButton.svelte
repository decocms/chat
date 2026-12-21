<script lang="ts">
  import SidebarBarButton from "../../lib/components/SidebarBarButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import { homeText, type HomeLanguage } from "../home/copy";
  import NewThreadComposer from "./NewThreadComposer.svelte";
  import { startThread, type RunRoomCommand } from "./newThread";
  /**
   * The + of a room's threads bar (Gimenes, deco.chat b1e9be13fb69 msg 4768): the Inbox's "Nova thread" without the
   * room step. It makes the thread in `room` with the first message (startThread) and opens it with `onopen`. `run`
   * is the open room's own `request` (the room-sidebar's), so its copy draws the thread at once. Any bar of a room
   * can draw it: `<NewThreadButton room={id} {lang} run={request} onopen={…} />`.
   */
  let {
    room,
    lang,
    run,
    onopen,
  }: {
    room: string;
    lang: HomeLanguage;
    run: RunRoomCommand;
    onopen: (thread: string) => void;
  } = $props();
  let open = $state(false);
</script>

<Popover bind:open>
  <PopoverTrigger>
    {#snippet child({ props })}<SidebarBarButton
        {...props}
        data-room-new-thread
        label={homeText(lang, "newThread")}
        ><Icon icon="plus" size={15} /></SidebarBarButton
      >{/snippet}
  </PopoverTrigger>
  <PopoverContent
    side="bottom"
    align="start"
    sideOffset={6}
    data-new-thread-panel
    class="flex w-80 max-w-[calc(100vw-16px)] flex-col gap-2 p-2 font-sans"
  >
    <NewThreadComposer
      {lang}
      {room}
      onstart={async (_room, first) => {
        const thread = await startThread(run, first, "Thread");
        open = false;
        onopen(thread);
      }}
    />
  </PopoverContent>
</Popover>
