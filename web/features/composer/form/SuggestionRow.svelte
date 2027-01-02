<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { phoneBarHere } from "../../phone-bar/here";
  import { cn } from "../../../lib/studio/cn";
  /** One row of the list over the field: an emoji, a room or a thread. */
  let {
    index,
    selected,
    onchoose,
    class: className,
    children,
    ...rest
  }: {
    index: number;
    selected: boolean;
    onchoose: (index: number) => void;
    children: Snippet;
  } & HTMLButtonAttributes = $props();
  const onPhone = phoneBarHere();
  const choose = () => onchoose(index);
  /** On the press: the field keeps the focus. */
  const press = (event: Event) => {
    event.preventDefault();
    choose();
  };
</script>

<button
  type="button"
  role="option"
  aria-selected={selected}
  {...rest}
  class={cn(
    "flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left",
    selected ? "bg-accent" : "hover:bg-accent",
    onPhone() && "min-h-touch",
    className,
  )}
  onpointerdown={press}
  onclick={choose}>{@render children()}</button
>
