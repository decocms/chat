<script lang="ts">
  import { cn } from "../../lib/studio/utils";
  import { vibeCube } from "./cube";
  /**
   * @vibe's face: the rail's cube, at rest, at an avatar's size. One shared
   * picture per theme (see `vibeCube`), so a channel full of @vibe costs one
   * WebGL draw. The picture is a third larger than the tile, as on the rail:
   * the shader leaves room around the cube. Without WebGL it falls back to ✦.
   */
  type Size = "3xs" | "2xs" | "xs" | "sm" | "base";
  let {
    size = "sm",
    class: className,
    chat = false,
  }: { size?: Size; class?: string; chat?: boolean } = $props();
  const box: Record<Size, string> = {
    "3xs": "size-3 text-[0.4375rem]",
    "2xs": "size-4 text-[0.5625rem]",
    xs: "size-6 text-[0.625rem]",
    sm: "size-8 text-xs",
    base: "size-10 text-sm",
  };
</script>

<span
  aria-hidden="true"
  data-avatar={chat ? "chat" : "vibe"}
  class={cn(
    "relative inline-grid shrink-0 place-items-center leading-none select-none",
    box[size],
    className,
  )}
  >{#if chat}<img
      src="/onboarding/logo.png"
      alt=""
      draggable="false"
      class="size-full dark:hidden"
    /><img
      src="/onboarding/logo-negative.png"
      alt=""
      draggable="false"
      class="hidden size-full dark:block"
    />{:else if $vibeCube}<img
      src={$vibeCube}
      alt=""
      draggable="false"
      class="pointer-events-none absolute -inset-1/6 size-4/3 max-w-none"
    />{:else}✦{/if}</span
>
