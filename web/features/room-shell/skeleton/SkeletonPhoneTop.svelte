<script lang="ts">
  import { searchPlaceholder } from "../../chat/roomSearch";
  import { topLine } from "../../phone-bar/model";
  import PhoneTopRow from "../../phone-bar/PhoneTopRow.svelte";
  import type { RoomSkeletonProps } from "../RoomSkeleton.svelte";
  import SkeletonLine from "./SkeletonLine.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** The row at the top of a conversation, for the people who have the phone's bar. */
  let {
    view,
    kept,
    onhome,
    threadsPage = false,
  }: { view: RoomSkeletonView; threadsPage?: boolean } & Pick<
    RoomSkeletonProps,
    "kept" | "onhome"
  > = $props();
  const title = () => (view.phoneThread ? (kept?.title ?? "") : view.title);
  const line = () => {
    const room = view.solo ? "chat" : view.title;
    return topLine(
      {
        waiting: !!view.waitingRow,
        done: false,
        room,
        normal: view.phoneThread ? room : "",
      },
      view.t,
    );
  };
  const searchLabel = () =>
    searchPlaceholder({ title: view.title, dm: view.dm }, view.t);
</script>

<PhoneTopRow
  t={view.t}
  title={title()}
  line={line()}
  searchLabel={searchLabel()}
  onback={onhome}
  newThreadPlaceholder={threadsPage && view.member}
  subtitle={view.roomMain && !view.channel}
  >{#snippet loading(width = "w-32 max-w-full")}<SkeletonLine
      {width}
    />{/snippet}</PhoneTopRow
>
