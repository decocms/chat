<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type { Translate } from "../../lib/translate";
  import type { TriggerProps } from "./emoji/opening.svelte";
  export type EmojiPickerProps = {
    t: Translate;
    open?: boolean;
    onpick: (value: string) => void;
    /** The 🙂 button: spread `props` on it (they open the picker and anchor the popover). */
    trigger?: Snippet<[TriggerProps]>;
    /** Before opening from the button; `false` keeps it closed. */
    onbeforeopen?: () => boolean | void;
    side?: "top" | "bottom" | "left" | "right";
    align?: "start" | "center" | "end";
    /** The pick moves focus itself (into a text field): closing after a pick leaves it there, not on the button. */
    keepFocusOnPick?: boolean;
    /** Whose recent emojis to show first (Recentes). */
    account?: string;
    [key: `data-${string}`]: string | undefined;
  };
</script>

<script lang="ts">
  // Every emoji, next to the 🙂 that opened it (Valls): a popover anchored to the button on a desktop (it flips and
  // shifts to stay on screen, so the composer's opens upward), a sheet from the bottom on a phone or a touch screen.
  // The caller renders its own button through `trigger`, spreading the props it gets.
  import EmojiPopover from "./emoji/EmojiPopover.svelte";
  import EmojiSheet from "./emoji/EmojiSheet.svelte";
  import { EmojiOpening } from "./emoji/opening.svelte";
  let {
    t,
    open = $bindable(false),
    onpick,
    trigger,
    onbeforeopen,
    side = "top",
    align = "end",
    keepFocusOnPick = false,
    account,
    ...data
  }: EmojiPickerProps = $props();
  const opening = new EmojiOpening({
    get open() {
      return open;
    },
    set open(next) {
      open = next;
    },
    get keepFocusOnPick() {
      return keepFocusOnPick;
    },
    onbeforeopen: () => onbeforeopen?.(),
    onpick: (value) => onpick(value),
  });
</script>

{#if opening.sheet}<EmojiSheet
    {opening}
    {t}
    {account}
    {trigger}
    {data}
  />{:else}<EmojiPopover
    {opening}
    {t}
    {account}
    {trigger}
    {side}
    {align}
    {data}
  />{/if}
