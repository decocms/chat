<script lang="ts">
  import { topLine } from "../../phone-bar/model";
  import PhoneBarRow from "../../phone-bar/PhoneBarRow.svelte";
  import type { RoomSkeletonProps } from "../RoomSkeleton.svelte";
  import SkeletonLine from "./SkeletonLine.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** The phone's one bar, at the bottom: in the field's pill, or alone under a list. */
  const props: {
    view: RoomSkeletonView;
    /** The threads list is in the chat's place. */
    panel?: boolean;
    within?: "field";
  } & Pick<RoomSkeletonProps, "kept" | "onhome"> = $props();
  const view = $derived(props.view);
  const thread = () => view.phoneThread && !props.panel;
  const title = () => (thread() ? (props.kept?.title ?? "") : view.title);
  const line = () => {
    const room = view.solo ? "chat" : view.title;
    return topLine(
      {
        waiting: !!view.waitingRow,
        done: false,
        room,
        normal: thread() ? room : "",
      },
      view.t,
    );
  };
  const tab = () => {
    if (!view.roomBar || !view.phoneThreads) return undefined;
    return view.main && !props.panel ? "chat" : "threads";
  };
</script>

<PhoneBarRow
  t={view.t}
  title={title()}
  line={line()}
  within={props.within}
  tab={tab()}
  onback={props.onhome}
  subtitle={view.roomMain && !view.channel}
  >{#snippet loading(width = "w-32 max-w-full")}<SkeletonLine
      {width}
    />{/snippet}</PhoneBarRow
>
