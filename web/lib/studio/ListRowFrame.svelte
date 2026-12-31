<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAnchorAttributes, HTMLAttributes } from "svelte/elements";
  import { listRowVariants, type ListRowVariants } from "./list-row";
  import { cn } from "./cn";

  /** The element of a list row: a link with `href`, your own element with `child`, else a `div`. */
  let {
    variant,
    interactive,
    selected,
    href,
    class: className,
    ref = $bindable(null),
    child,
    content,
    ...rest
  }: ListRowVariants &
    Omit<
      HTMLAttributes<HTMLElement>,
      "style" | "class" | "children" | "title" | "content"
    > &
    Pick<HTMLAnchorAttributes, "href" | "target" | "rel" | "download"> & {
      /** The current item of a list, e.g. the open section. */
      selected?: boolean;
      class?: string;
      ref?: HTMLElement | null;
      /** Render as your own element: spread `props` on it and render `content` inside. */
      child?: Snippet<[{ props: Record<string, unknown>; content: Snippet }]>;
      content: Snippet;
    } = $props();

  const isLink = () => href !== undefined && href !== null;
  const opens = () => interactive ?? (Boolean(child) || isLink());
  const attributes = () => ({
    "data-slot": "list-row",
    "aria-current": selected || undefined,
    ...rest,
    class: cn(listRowVariants({ variant, interactive: opens() }), className),
  });
</script>

{#if child}
  {@render child({ props: attributes(), content })}
{:else if isLink()}
  <a bind:this={ref} {href} {...attributes()}>{@render content()}</a>
{:else}
  <div bind:this={ref} {...attributes()}>{@render content()}</div>
{/if}
