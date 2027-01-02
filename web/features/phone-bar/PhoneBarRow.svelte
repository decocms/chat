<script lang="ts" module>
  import { buttonVariants } from "../../lib/studio/button";
  import { cn } from "../../lib/studio/cn";
  import {
    PILL_ACTION,
    PILL_BACK,
    PILL_FOOT,
    PILL_JOINED,
    PILL_RETURNS,
    PILL_ROOM,
    PILL_ROUND,
    PILL_TAB,
  } from "./look";

  /** The name, as a button and while the room loads. */
  const PLACE =
    "@container h-12 min-w-0 flex-1 shrink items-center justify-start gap-1 rounded-3xl px-1 text-left font-normal";
  const PLACE_ONLY = cn(buttonVariants({ variant: "ghost" }), PLACE);
  const LINE = {
    waiting: "font-medium text-brand-purple-text",
    failed: "font-medium text-destructive-text",
    draft: "text-muted-foreground",
    done: "text-muted-foreground",
    normal: "text-muted-foreground",
  } as const;
  const nothing = () => {};
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { Translate } from "../../lib/translate";
  import PhoneBarItem from "../app-navigation/PhoneBarItem.svelte";
  import { placeLabel, type BarLine, type RoomTab } from "./model";
  import PhoneGrip from "./PhoneGrip.svelte";
  import { pullsUp } from "./pull";
  /** The phone's bar as it is drawn: Back, where you are (it opens the drawer), and the room's tabs or the pencil. The
   *  room fills it (PhoneRoomRow), and so does the room that still loads (RoomSkeleton), so it does not move when the room
   *  comes. It is a pill over the page, or the last row of the field's pill, or the foot of the open drawer, at the same
   *  place on the screen (look.ts). */
  const props: {
    t: Translate;
    title: string;
    line: BarLine;
    /** What is on screen (tests read it). */
    place?: string;
    /** "field": in the pill of a conversation's field. "drawer": at the foot of the open drawer. */
    within?: "field" | "drawer";
    /** Which of the room's two lists you are in. Absent where the room has no threads. */
    tab?: RoomTab;
    /** Goes to one of them; without it they are only drawn (the room still loads). */
    onpick?: (tab: RoomTab) => void;
    /** The pencil's name; null: there is nothing to write here. */
    pencil?: { label: string; draft: boolean } | null;
    onback?: (event: MouseEvent) => void;
    /** Opens the drawer, or closes it; without it the name is only a name (the room still loads). */
    onplace?: () => void;
    /** A pull up on it. */
    onpull?: () => void;
    onwrite?: () => void;
    /** The name is not known yet: a line in its place. */
    loading?: Snippet<[width?: string]>;
    /** The second line is not known yet either. */
    subtitle?: boolean;
    /** It comes back in the place of the composer that closed. */
    returns?: boolean;
  } = $props();
  const drawer = $derived(props.within === "drawer");
  const pull = () => props.onpull ?? nothing;
  const threads = () => props.onpick?.("threads");
  const chat = () => props.onpick?.("chat");
</script>

{#snippet name()}<span class="flex min-w-0 flex-1 flex-col"
    >{#if props.title || !props.loading}<span
        data-phone-bar-title
        class="truncate text-base leading-5 font-semibold">{props.title}</span
      >{:else}<span class="flex h-5 items-center"
        >{@render props.loading("w-24")}</span
      >{/if}{#if props.line.text}<span
        data-phone-bar-line={props.line.kind}
        class={[
          "flex min-w-0 items-center gap-1 text-xs leading-4",
          LINE[props.line.kind],
        ]}
        >{#if props.line.kind === "done"}<Icon
            icon="check-circle"
            size={12}
            class="size-3 shrink-0 text-success"
          />{/if}<span class="min-w-0 truncate">{props.line.text}</span></span
      >{:else if props.subtitle && props.loading}<span
        class="flex h-4 items-center">{@render props.loading("w-24")}</span
      >{/if}</span
  ><Icon
    icon={drawer ? "chevron-down" : "chevron-up"}
    size={16}
    class="size-4 shrink-0 text-muted-foreground @max-[5rem]:hidden"
  />{/snippet}
{#snippet row()}<Button
    variant="ghost"
    data-phone-bar-back
    aria-label={props.t("Voltar")}
    class={PILL_BACK}
    onclick={props.onback}
    ><Icon icon="arrow-left" size={22} class="size-5.5" /></Button
  >
  {#if props.onplace}<Button
      variant="ghost"
      data-phone-bar-place={props.place}
      aria-haspopup="dialog"
      aria-expanded={drawer}
      aria-label={placeLabel(props.title, props.line, drawer, props.t)}
      class={PLACE}
      onclick={props.onplace}>{@render name()}</Button
    >{:else}<span class={PLACE_ONLY}>{@render name()}</span>{/if}
  {#if props.tab}<PhoneBarItem
      t={props.t}
      label={props.t("Threads")}
      icon="layers-two-01"
      active={props.tab === "threads"}
      inert={!props.onpick}
      data-phone-room-tab="threads"
      class={PILL_TAB}
      onclick={threads}
    /><PhoneBarItem
      t={props.t}
      label={props.t("Chat")}
      aria-label={props.t("Chat da sala")}
      icon="message-circle-01"
      active={props.tab === "chat"}
      inert={!props.onpick}
      data-phone-room-tab="chat"
      class={PILL_TAB}
      onclick={chat}
    />{:else if props.pencil}<Button
      variant="ghost"
      data-phone-bar-write
      aria-label={props.pencil.label}
      class={PILL_ACTION}
      onclick={props.onwrite}
      ><span class={PILL_ROUND}
        ><Icon
          icon="pencil-01"
          size={20}
          class="size-5"
        />{#if props.pencil.draft}<span
            data-phone-bar-draft
            class="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-brand ring-2 ring-background"
          ></span>{/if}</span
      ></Button
    >{/if}{/snippet}

{#if drawer}<div data-phone-drawer-foot class={["pt-2", PILL_JOINED]}>
    {@render row()}
  </div>{:else}<div class={props.within ? "contents" : ["pt-2", PILL_FOOT]}>
    <nav
      data-phone-room-bar={props.within ?? "alone"}
      aria-label={props.t("Barra da sala")}
      class={[
        props.within ? PILL_JOINED : PILL_ROOM,
        props.returns && PILL_RETURNS,
      ]}
      use:pullsUp={pull()}
    >
      <PhoneGrip field={!!props.within} onopen={props.onplace} />
      {@render row()}
    </nav>
  </div>{/if}
