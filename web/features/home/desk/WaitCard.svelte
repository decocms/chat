<script lang="ts">
  import type { MeResult } from "../../../../shared/schemas";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import { fanClasses } from "../deskHand";
  import { opensElsewhere } from "../link";
  import {
    claudeWait,
    dmEntry,
    homeWaitText,
    roomIcon,
    roomLabel,
    targetHref,
    waitTarget,
    type Wait,
  } from "../model";
  import type { HomeBridge } from "../types";
  import WaitFrom from "./WaitFrom.svelte";
  /** One card of the hand: the room, who waits, and what they need from you. */
  const props: {
    wait: Wait;
    me: MeResult;
    home: HomeBridge;
    /** Its place in the hand, of `count`; the first is in front. */
    place: number;
    count: number;
    /** In the grid, not in the fan. */
    dealt: boolean;
    /** On screen whole enough to get the focus. */
    reachable: boolean;
  } = $props();
  const target = $derived(waitTarget(props.wait));
  const kind = () =>
    claudeWait(props.wait)
      ? "claude"
      : props.wait.ref.startsWith("t")
        ? "review"
        : "ask";
  const dm = $derived(dmEntry(props.me, props.wait.book_id));
  const roomPicture = () => {
    const room = props.me.books.find((book) => book.id === props.wait.book_id);
    return room && roomIcon(room);
  };
  const place = () =>
    roomLabel(props.me, props.wait.book_id, props.wait.room, props.home.lang) +
    (props.wait.topic ? ` › ${props.wait.topic}` : "");
  // The card with the focus goes behind the fan when you scroll up: it keeps the focus until you leave it.
  let focused = $state(false);
  const focus = () => (focused = true);
  const blur = () => (focused = false);
  const open = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (opensElsewhere(event)) return;
    event.preventDefault();
    if (event.currentTarget.isConnected) props.home.onnavigate(target);
  };
</script>

<a
  href={targetHref(target)}
  data-home-card={props.wait.ref}
  data-wait-kind={kind()}
  inert={!props.reachable && !focused}
  class={[
    "group/card flex flex-col gap-2 overflow-hidden rounded-[22px] bg-card px-[18px] py-4 text-foreground no-underline shadow-[0_0_0_1px_var(--vb-hairline),0_1px_2px_rgb(0_0_0/.04),0_-6px_28px_-12px_rgb(0_0_0/.18)] outline-none transition-shadow duration-150 focus-visible:ring-2 focus-visible:ring-ring",
    props.dealt
      ? "relative min-h-[176px] max-md:min-h-0 hover:shadow-[0_0_0_1px_var(--vb-input),0_8px_24px_-8px_rgb(0_0_0/.25)]"
      : [
          "absolute top-0 right-0 left-0 mx-auto h-[320px] w-[340px] origin-bottom max-md:h-[210px] max-md:w-[min(340px,calc(100%-16px))]",
          fanClasses(props.place, props.count),
        ],
  ]}
  onfocus={focus}
  onblur={blur}
  onclick={open}
  ><span
    class={[
      "flex flex-col gap-2 transition-opacity duration-200",
      !props.dealt && props.place > 0 && "opacity-35",
    ]}
    ><span
      class="flex min-w-0 items-center gap-2 text-xs leading-5 text-muted-foreground"
      >{#if dm}<Avatar
          subject={{ kind: "person", email: dm.email, version: dm.version }}
          size="xs"
          class="size-6"
        />{:else}<Avatar
          subject={{
            kind: "room",
            title: props.wait.room,
            picture: roomPicture(),
          }}
          size="xs"
        />{/if}<span class="min-w-0 truncate">{place()}</span></span
    ><WaitFrom
      wait={props.wait}
      me={props.me}
      lang={props.home.lang}
      ago={props.home.ago}
    /><b
      class="line-clamp-4 text-[17px] leading-[1.3] font-medium tracking-[-0.01em] break-words"
      >{homeWaitText(props.wait, props.home.lang)}</b
    ></span
  ></a
>
