<script lang="ts">
  import { roomIconUrl } from "../../../../shared/avatar";
  import type { MeData } from "../../../../shared/schemas";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  let {
    room,
    disabled,
    quiet,
    onland,
  }: {
    room: MeData["books"][number];
    disabled: boolean;
    quiet: string;
    onland: (room: { id: string; title: string }) => void;
  } = $props();
  const uid = $props.id();
  const open = () => onland({ id: room.id, title: room.title ?? "" });
  function lastLine() {
    if (!room.last_text) return quiet;
    return room.last_by_name
      ? `${room.last_by_name}: ${room.last_text}`
      : room.last_text;
  }
</script>

<li>
  <button
    type="button"
    onclick={open}
    {disabled}
    aria-labelledby={`${uid}-text`}
    class="group flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
  >
    <Avatar
      subject={{
        kind: "room",
        title: room.title ?? "",
        picture: roomIconUrl(room.id, room.icon),
      }}
      size="sm"
    />
    <span id={`${uid}-text`} class="flex min-w-0 flex-1 flex-col">
      <span class="truncate text-sm font-medium">{room.title}</span>
      <span class="truncate text-xs text-muted-foreground">{lastLine()}</span>
    </span>
    <Icon
      icon="arrow-right"
      size={16}
      class="shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
    />
  </button>
</li>
