<script lang="ts">
  import CommandItem from "../../../lib/studio/CommandItem.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import RoomAvatar from "../../rooms/RoomAvatar.svelte";
  import type { ForwardDestination } from "../destinations";
  let {
    row,
    going,
    lang,
    onchoose,
  }: {
    row: ForwardDestination;
    /** The key of the destination that the messages are going to, or "". */
    going: string;
    lang: "pt" | "en";
    onchoose: (row: ForwardDestination) => void;
  } = $props();
  const choose = () => onchoose(row);
</script>

<CommandItem
  size="lg"
  value={row.key}
  data-forward-target={row.key}
  disabled={going !== "" && going !== row.key}
  onSelect={choose}
>
  {#if row.thread !== "main"}<!-- A thread: the icon the search (Cmd+K) gives one. -->
    <span
      class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
      ><Icon icon="target-04" class="size-4" /></span
    >{:else}<RoomAvatar
      title={row.group === "here" ? row.detail || row.title : row.title}
      icon={row.icon}
      person={row.person}
      {lang}
      size="md"
      surface="background"
    />{/if}
  <span class="flex min-w-0 flex-1 flex-col">
    <span class="truncate font-medium">{row.title}</span>
    {#if row.detail}<span class="truncate text-xs text-muted-foreground"
        >{row.detail}</span
      >{/if}
  </span>
  {#if going === row.key}<Spinner class="size-4 text-muted-foreground" />{/if}
</CommandItem>
