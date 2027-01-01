<script lang="ts">
  import { avatarVariants } from "../../lib/studio/avatar";
  import { cn } from "../../lib/studio/cn";
  import { tintDot, tintInk } from "../app-navigation/tints";
  import type { IconIdea } from "./iconIdeas";
  /** One idea of "Ícone da sala" (iconIdeas.ts) as a room tile: the same shape as the room's avatar of that size, its
   *  room color and its emoji or initials. `images.ts` ideaPng draws the same tile as the PNG that is saved. */
  let {
    idea,
    size = "lg",
    class: className,
  }: {
    idea: IconIdea;
    size?: "xs" | "sm" | "lg" | "xl";
    class?: string;
  } = $props();
  const tileClass = () =>
    cn(
      avatarVariants({ shape: "square", size }),
      tintDot(idea.tint),
      tintInk(idea.tint),
      "grid shrink-0 place-items-center leading-none font-semibold select-none",
      idea.kind === "emoji" &&
        (size === "xl"
          ? "text-4xl"
          : size === "lg"
            ? "text-2xl"
            : size === "sm"
              ? "text-base"
              : "text-xs"),
      className,
    );
</script>

<span aria-hidden="true" data-icon-idea={idea.kind} class={tileClass()}
  >{idea.text}</span
>
