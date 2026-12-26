<script lang="ts">
  // Emoji reactions (Gui #2724): chips under the message (yours highlighted, who reacted in a hover card), a click toggles yours;
  // the quick ones live in the hover toolbar, with the actions (Valls); 🙂 next to the chips opens every emoji in a popover. The Book keeps them
  // (messages.reactions) and pushes a "reactions" event.
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
  } from "../../app/chatTypes";
  import Icon from "../../lib/studio/Icon.svelte";
  import EmojiPicker from "../composer/EmojiPicker.svelte";
  import ReactionEmoji from "../composer/ReactionEmoji.svelte";
  import { reactionLabel } from "../../../shared/customEmoji";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { OWN_REACTION } from "./reactions";
  import { optimisticReactions } from "./optimisticReactions";
  import type { ChipMotion } from "./arrivals";
  let {
    message,
    roomId,
    me,
    motions,
    left,
    onleft = () => {},
    actions,
    vb,
  }: {
    message: ChatMessage;
    roomId: string;
    me: string;
    /** The chips that pop in, whose count moves or that leave, after the message was drawn (arrivals.ts). */
    motions?: ReadonlyMap<string, ChipMotion>;
    /** The leaving chips that already folded away (`leaveKey`), kept by Message: its row goes with the last one. */
    left?: ReadonlySet<string>;
    onleft?: (key: string) => void;
    actions: ChatActions;
    vb: ChatBridge;
  } = $props();
  // The emoji popover. While it is open the row stays as it was (the quick ones too): the pointer is in the popover,
  // not on the message, and nothing under it moves or disappears.
  let open = $state(false);
  const motion = (emoji: string) => motions?.get(emoji);
  // The chips, and in its old place each chip whose last reaction just left: it rolls to 0, then folds away.
  const all = $derived.by(() => {
    const chips = Object.entries(message.reactions ?? {}).filter(
      ([, who]) => who.length,
    );
    for (const [emoji, move] of motions ?? [])
      if (move.gone && !left?.has(leaveKey(emoji, move)))
        chips.splice(Math.min(move.at, chips.length), 0, [emoji, []]);
    return chips;
  });
  const nameOf = (w: string) =>
    w === me
      ? vb.t("você")
      : w.endsWith("#agent")
        ? vb.t("Claude de {who}", { who: vb.name(w.slice(0, -6)) })
        : vb.name(w);
  const who = (list: string[]) => list.map(nameOf).join(", ");
  // The hover card's line, like Discord's: "Ana, Bruno and you reacted" (past 6 names, "and N more").
  const reacted = (list: string[]) => {
    const names = list.map(nameOf),
      shown = names.slice(0, 6),
      rest = names.length - shown.length;
    const people = rest
      ? vb.t("{names} e mais {n}", { names: shown.join(", "), n: rest })
      : shown.length > 1
        ? vb.t("{names} e {last}", {
            names: shown.slice(0, -1).join(", "),
            last: shown.at(-1) ?? "",
          })
        : (shown[0] ?? "");
    return names.length > 1
      ? vb.t("{people} reagiram", { people })
      : vb.t("{people} reagiu", { people });
  };
  /** Shown while the mouse is on the message (or focus is in it), or while the emoji popover is open. */
  const HOVER_ONLY =
    "invisible opacity-0 transition-[opacity,visibility] duration-150 pointer-fine:group-hover:visible pointer-fine:group-hover:opacity-100 pointer-fine:group-has-focus-visible:visible pointer-fine:group-has-focus-visible:opacity-100 in-data-[picking]:visible in-data-[picking]:opacity-100 motion-reduce:transition-none";
  // The motion of a chip (Gimenes, "R2"). CSS only: each class names a keyframe of web/styles/tailwind.css. A new chip
  // pops from 0 to 115% and settles; its slot opens from 0 width, so the 🙂 button next to it slides over. A count
  // that goes up bumps the chip (two names of one keyframe, so each bump starts again); one that goes down does not.
  // Reduced motion: the new chip fades in for 140 ms, nothing bumps, a count swaps.
  // A pop has no `from`: it is a new chip (also one that comes back after it left).
  const chipClass = (move: ChipMotion | undefined) =>
    !move
      ? ""
      : move.from === undefined
        ? "animate-reaction-pop motion-reduce:animate-reaction-fade"
        : move.up
          ? move.seq % 2
            ? "animate-reaction-bump motion-reduce:animate-none"
            : "animate-reaction-bump-again motion-reduce:animate-none"
          : "";
  const emojiClass = (move: ChipMotion | undefined) =>
    !move
      ? ""
      : move.from === undefined
        ? "animate-reaction-wobble motion-reduce:animate-none"
        : move.up
          ? "animate-reaction-emoji-bump motion-reduce:animate-none"
          : "";
  // The slot of a new chip clips the chip sideways while it opens (`overflow-x-clip`), so the chip does not paint over
  // the 🙂 button next to it; it grows from its left edge. After the opening the slot clips nothing (a focus ring).
  // A leaving chip's slot fades and closes after the roll to 0, and then the chip is removed (`onleft`). With reduced
  // motion it only fades for 140 ms: an animation still, so its animationend removes it.
  const slotClass = (move: ChipMotion | undefined, opened: boolean) =>
    !move
      ? ""
      : move.gone
        ? "pointer-events-none animate-reaction-slot-close overflow-x-clip motion-reduce:animate-reaction-fade-out"
        : move.from === undefined
          ? [
              "animate-reaction-slot motion-reduce:animate-none",
              !opened && "overflow-x-clip motion-reduce:overflow-x-visible",
            ]
          : "";
  const leaveKey = (emoji: string, move: ChipMotion) => `${emoji}:${move.seq}`;
  const opened = new SvelteSet<string>();
  // The number rolls: the new one comes in from below (up) or from above (down); the old one leaves the other way and
  // is gone after its roll, so the chip keeps the width of the number it shows.
  const countClass = (move: ChipMotion | undefined) =>
    !move
      ? ""
      : move.from === undefined
        ? "animate-count-in-late motion-reduce:animate-none"
        : move.up
          ? "animate-count-in-up motion-reduce:animate-none"
          : "animate-count-in-down motion-reduce:animate-none";
  const rolled = new SvelteSet<string>();
  // At once (optimisticReactions.ts): the chip moves now; a refusal puts it back and shakes it.
  function react(emoji: string) {
    optimisticReactions.toggle(roomId, message, emoji, me, actions.request);
  }
  // A chip whose new reaction was refused is a leaving chip for a moment (arrivals.ts, `gone`), so it still shakes.
  const shaking = (emoji: string) =>
    $optimisticReactions.failed.has(
      optimisticReactions.key(roomId, message.id, emoji),
    );
</script>

<!-- The chips (yours highlighted, who reacted on hover), then a button that opens the emoji popover. The hover-only
     button always takes its place, hidden: showing it moves nothing (no layout shift on hover). 24px, the row's height. -->
<div
  data-message-reactions
  data-picking={open || undefined}
  class="flex flex-wrap items-center gap-1"
>
  {#each all as [emoji, list] (emoji)}{@const move = motion(emoji)}{@const own =
      list.includes(
        me,
      )}{@const roll = `${emoji}:${move?.seq}`}<!-- The chip's
       slot: a grid of one column that opens from 0 width when the chip pops in, so the button next to it slides. -->
    <span
      data-reaction-slot
      data-reaction-leaving={move?.gone || undefined}
      class={[
        "inline-grid grid-cols-[minmax(0,1fr)]",
        slotClass(move, opened.has(roll)),
      ]}
      onanimationend={(event) => {
        if (event.target !== event.currentTarget || !move) return;
        if (move.gone) onleft(leaveKey(emoji, move));
        else opened.add(roll);
      }}
      ><span class="min-w-0"
        ><Tooltip>
          <TooltipTrigger>
            {#snippet child({ props })}<button
                {...props}
                type="button"
                aria-label={`${reactionLabel(emoji)} ${who(list)}`}
                aria-pressed={own}
                data-reaction-arrive={move?.pop || undefined}
                data-reaction-count={move && move.from !== undefined
                  ? move.up
                    ? "up"
                    : "down"
                  : undefined}
                class={[
                  "inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-full border border-solid px-2 text-base leading-none transition-colors",
                  own
                    ? OWN_REACTION
                    : "border-transparent bg-muted hover:border-border",
                  move && move.from === undefined && "origin-left",
                  chipClass(move),
                  shaking(emoji) &&
                    "animate-reaction-shake motion-reduce:animate-none",
                ]}
                data-reaction-failed={shaking(emoji) || undefined}
                disabled={move?.gone || undefined}
                onclick={() => {
                  // A leaving chip reacts no more (also not from the keyboard while it folds).
                  if (!move?.gone) react(emoji);
                }}
                >{#key move?.seq}<span
                    data-reaction-emoji
                    class={["inline-block", emojiClass(move)]}
                    ><ReactionEmoji {emoji} /></span
                  >{/key}<b
                  data-reaction-number
                  class={[
                    "inline-grid overflow-hidden text-xs tabular-nums",
                    own
                      ? "font-semibold text-brand-purple-text"
                      : "font-medium text-muted-foreground",
                  ]}
                  >{#key move?.seq}{#if move?.from !== undefined && !rolled.has(roll)}<span
                        aria-hidden="true"
                        data-reaction-old
                        class={[
                          "col-start-1 row-start-1 motion-reduce:hidden",
                          move.up
                            ? "animate-count-out-up"
                            : "animate-count-out-down",
                        ]}
                        onanimationend={() => rolled.add(roll)}
                        >{move.from}</span
                      >{/if}<span
                      class={["col-start-1 row-start-1", countClass(move)]}
                      >{list.length}</span
                    >{/key}</b
                ></button
              >{/snippet}
          </TooltipTrigger>
          <!-- Who reacted, on hover (and focus): the emoji big, then the names. -->
          <TooltipContent
            side="top"
            sideOffset={6}
            data-reaction-who={emoji}
            class="flex max-w-64 items-center gap-2.5 py-2 text-left"
            ><span aria-hidden="true" class="text-2xl leading-none"
              ><ReactionEmoji {emoji} class="size-8" /></span
            ><span class="min-w-0 font-normal leading-4">{reacted(list)}</span
            ></TooltipContent
          >
        </Tooltip></span
      ></span
    >{/each}
  <!-- Every other emoji, in a popover next to this button (like Discord's and Slack's "add reaction"). Only on hover,
       also when the message has chips (Gimenes #5477); phones react from the long press. -->
  <EmojiPicker
    t={vb.t}
    bind:open
    account={me}
    company
    onpick={react}
    side="top"
    align="start"
    data-emoji-popover={String(message.id)}
  >
    {#snippet trigger(props)}<button
        {...props}
        type="button"
        aria-label={vb.t("Reagir a esta mensagem")}
        title={vb.t("Reagir a esta mensagem")}
        data-add-reaction
        class="{HOVER_ONLY} inline-flex h-6 pointer-coarse:hidden cursor-pointer items-center justify-center rounded-full border border-solid border-transparent bg-muted px-2 text-muted-foreground transition-colors hover:border-border hover:text-foreground data-[state=open]:border-border data-[state=open]:text-foreground"
        ><Icon icon="face-smile" size={16} /></button
      >{/snippet}
  </EmojiPicker>
</div>
