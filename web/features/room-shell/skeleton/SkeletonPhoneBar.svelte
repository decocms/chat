<script lang="ts">
  import { barLine } from "../../phone-bar/model";
  import PhoneBarRow from "../../phone-bar/PhoneBarRow.svelte";
  import type { RoomSkeletonProps } from "../RoomSkeleton.svelte";
  import SkeletonLine from "./SkeletonLine.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** The phone's one bar, at the bottom. */
  let {
    view,
    kept,
    panel,
    onhome,
  }: {
    view: RoomSkeletonView;
    /** The threads list is in the chat's place. */
    panel: boolean;
  } & Pick<RoomSkeletonProps, "kept" | "onhome"> = $props();
  const title = () => {
    if (panel) return view.t("Threads");
    return view.phoneThread ? (kept?.title ?? "") : view.title;
  };
  const line = () => {
    const normal =
      panel || view.phoneThread ? (view.solo ? "chat" : view.title) : "";
    return barLine({ waiting: !!view.waitingRow, draft: null, normal }, view.t);
  };
  const pencil = () =>
    view.channel || !view.member
      ? null
      : {
          label: view.t(panel ? "Nova thread" : "Escrever mensagem"),
          draft: false,
        };
</script>

<PhoneBarRow
  t={view.t}
  title={title()}
  line={line()}
  pencil={pencil()}
  onback={onhome}
  subtitle={view.roomMain && !panel && !view.channel}
  >{#snippet loading(width = "w-32 max-w-full")}<SkeletonLine
      {width}
    />{/snippet}</PhoneBarRow
>
