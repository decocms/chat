<script lang="ts">
  import { Slider as SliderPrimitive } from "bits-ui";
  import { untrack } from "svelte";
  import { cn } from "./cn";
  import { pageSteps, thumbName } from "./slider";

  type RootProps = Extract<SliderPrimitive.RootProps, { type: "multiple" }>;

  /** Ported from @decocms/ui `Slider`: `value` is always an array, one thumb per entry; `defaultValue` is an initial `value`. */
  let {
    value = $bindable(),
    thumbLabel,
    thumbValueText,
    onpointerdown,
    onkeydown,
    ref = $bindable(null),
    class: className,
    ...rest
  }: Omit<RootProps, "type" | "class" | "style" | "children" | "child"> & {
    class?: string;
    /** Each thumb's accessible name (the root's `aria-label` doesn't reach the focusable `role="slider"` thumb). */
    thumbLabel?: string;
    /** What a screen reader says for the value, e.g. "40%". */
    thumbValueText?: string;
  } = $props();

  // An uncontrolled slider starts at `min`; later changes to `min` do not reset it.
  const lowest = () => rest.min ?? 0;
  value ??= [untrack(lowest)];
  // The thumb takes focus on press; the ring is for keyboard focus only.
  let pointer = $state(false);

  const press: typeof onpointerdown = (event) => {
    pointer = true;
    onpointerdown?.(event);
  };
  /** Page Up and Page Down are ours: Bits UI leaves those keys alone. */
  const key: typeof onkeydown = (event) => {
    pointer = false;
    onkeydown?.(event);
    if (event.key !== "PageUp" && event.key !== "PageDown") return;
    const { min, max, step, disabled } = rest;
    if (disabled || Array.isArray(step) || !value || !ref) return;
    const thumbs = [...ref.querySelectorAll("[data-slot=slider-thumb]")];
    const index = thumbs.findIndex((thumb) => thumb === event.target);
    if (index < 0) return;
    event.preventDefault();
    const direction = event.key === "PageUp" ? 1 : -1;
    const updated = pageSteps(value, index, direction, { min, max, step });
    if (updated === value) return;
    value = updated;
    rest.onValueChange?.(updated);
    rest.onValueCommit?.(updated);
  };
</script>

<SliderPrimitive.Root
  type="multiple"
  bind:value
  bind:ref
  data-slot="slider"
  {...rest}
  data-pointer={pointer ? "" : undefined}
  onpointerdown={press}
  onkeydown={key}
  class={cn(
    "relative flex w-full touch-none items-center py-2 select-none data-[disabled]:opacity-50 data-[orientation=vertical]:px-2 data-[orientation=vertical]:py-0 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-44 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col",
    className,
  )}
>
  {#snippet children({ thumbItems })}
    <span
      data-slot="slider-track"
      data-orientation={rest.orientation ?? "horizontal"}
      class="bg-muted relative grow overflow-hidden rounded-full data-[orientation=horizontal]:h-1 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1"
    >
      <SliderPrimitive.Range
        data-slot="slider-range"
        class="bg-primary absolute data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full"
      />
    </span>
    <!-- The ::after pad grows the grab target to 40px without changing the knob. -->
    {#each thumbItems as thumb (thumb.index)}
      <SliderPrimitive.Thumb
        index={thumb.index}
        data-slot="slider-thumb"
        aria-label={thumbLabel ?? thumbName(thumb.index, thumbItems.length)}
        aria-valuetext={thumbValueText}
        class="relative block size-4 shrink-0 cursor-grab rounded-full bg-[#fff] shadow-edge transition-transform duration-150 after:absolute after:-inset-3 after:rounded-full after:content-[''] hover:scale-110 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 in-data-pointer:outline-none! active:scale-110 active:cursor-grabbing disabled:pointer-events-none motion-reduce:transition-none"
      />
    {/each}
  {/snippet}
</SliderPrimitive.Root>
