<script lang="ts" module>
  const HEIGHT = { default: "h-10", sm: "h-9" } as const;
</script>

<script lang="ts">
  import { Command as CommandPrimitive } from "bits-ui";
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";
  import { cn } from "./cn";

  /** `sm` is the input of a Command used as a MENU rather than a palette. `underline` is the palette's search row; `boxed` a standalone field above a separate list. */
  let {
    class: className,
    size = "default",
    variant = "underline",
    action,
    value = $bindable(""),
    onValueChange,
    oninput,
    ref = $bindable(null),
    ...rest
  }: Omit<CommandPrimitive.InputProps, "size" | "child" | "children"> & {
    /** Shadows the HTML `size` attribute, which a search input has no use for. */
    size?: "default" | "sm";
    variant?: "underline" | "boxed";
    /** Trailing control on the search row, e.g. a way out to a fuller picker. */
    action?: Snippet;
    onValueChange?: (search: string) => void;
  } = $props();

  const search: CommandPrimitive.InputProps["oninput"] = (event) => {
    oninput?.(event);
    onValueChange?.(event.currentTarget.value);
  };
</script>

<div
  data-slot="command-input-wrapper"
  data-variant={variant}
  class={cn(
    "flex items-center gap-2 px-3",
    HEIGHT[size],
    variant === "boxed"
      ? "rounded-xl border border-input bg-transparent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-solid has-[:focus-visible]:outline-ring has-[:focus-visible]:outline-offset-2"
      : "border-border border-b",
  )}
>
  <!-- The boxed field carries its own frame, so the magnifier would be a second thing saying "type here". -->
  {#if variant !== "boxed"}
    <Icon icon="search-md" class="size-4 shrink-0 text-muted-foreground" />
  {/if}
  <CommandPrimitive.Input
    bind:value
    bind:ref
    data-slot="command-input"
    class={cn(
      "placeholder:text-muted-foreground flex w-full rounded-md bg-transparent text-sm pointer-coarse:text-[16px] outline-hidden disabled:cursor-not-allowed disabled:opacity-50",
      HEIGHT[size],
      className,
    )}
    oninput={search}
    {...rest}
  />
  {@render action?.()}
</div>
