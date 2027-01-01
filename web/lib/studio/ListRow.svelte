<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type { HTMLAnchorAttributes, HTMLAttributes } from "svelte/elements";
  import type { ListRowVariants } from "./list-row";

  /** One thing in a list: lead, title over meta, and an optional trailing action. `asChild` became `href` for a link and the `child` snippet for any other element. */
  type ListRowProps = ListRowVariants &
    Omit<
      HTMLAttributes<HTMLElement>,
      "style" | "class" | "children" | "title"
    > &
    Pick<HTMLAnchorAttributes, "href" | "target" | "rel" | "download"> & {
      /** An icon, an avatar or a project tile. */
      lead?: Snippet;
      title: string | Snippet;
      meta?: string | Snippet;
      /** An action or a value at the end of the row. */
      trailing?: Snippet;
      /** The current item of a list, e.g. the open section. */
      selected?: boolean;
      class?: string;
      ref?: HTMLElement | null;
      /** Render as your own element: spread `props` on it and render `content` inside. */
      child?: Snippet<[{ props: Record<string, unknown>; content: Snippet }]>;
    };
</script>

<script lang="ts">
  import { listRowClass, listRowLook } from "./list-row";

  let {
    lead,
    title,
    meta,
    trailing,
    variant,
    interactive,
    selected,
    href,
    class: className,
    ref = $bindable(null),
    child,
    ...rest
  }: ListRowProps = $props();

  const opens = () => interactive ?? (Boolean(child) || href != null);
  const attributes = () => ({
    "data-slot": "list-row",
    "aria-current": selected || undefined,
    ...rest,
    class: listRowClass(variant, opens(), className),
  });
</script>

{#snippet content()}
  {@const look = listRowLook(variant)}
  {#if lead}
    <span class={look.lead}>{@render lead()}</span>
  {/if}
  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
    <span class={look.title}
      >{#if typeof title === "string"}{title}{:else}{@render title()}{/if}</span
    >
    {#if meta}
      <span class={look.meta}
        >{#if typeof meta === "string"}{meta}{:else}{@render meta()}{/if}</span
      >
    {/if}
  </div>
  {@render trailing?.()}
{/snippet}

{#if child}
  {@render child({ props: attributes(), content })}
{:else if href != null}
  <a bind:this={ref} {href} {...attributes()}>{@render content()}</a>
{:else}
  <div bind:this={ref} {...attributes()}>{@render content()}</div>
{/if}
