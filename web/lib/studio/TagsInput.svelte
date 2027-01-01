<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements";
  import TagsInputField from "./TagsInputField.svelte";
  import TagsInputTag from "./TagsInputTag.svelte";
  import { cn } from "./cn";

  /** Free text that turns into tags: emails, keywords, labels. `bind:value` replaces React's `defaultValue`/`value` pair. */
  let {
    value = $bindable([]),
    onValueChange,
    validate,
    removeLabel = (tag) => `Remove ${tag}`,
    class: className,
    ref = $bindable(null),
    ...field
  }: Omit<
    HTMLInputAttributes,
    "value" | "style" | "class" | "children" | "files"
  > & {
    value?: string[];
    onValueChange?: (tags: string[]) => void;
    /** Characters that end a tag while typing or pasting. Enter always does. */
    delimiters?: string[];
    /** False marks a tag as invalid: it stays, painted red, so it can be fixed. */
    validate?: (tag: string) => boolean;
    /** Accessible name of each tag's remove button, translated by the caller. */
    removeLabel?: (tag: string) => string;
    class?: string;
    ref?: HTMLInputElement | null;
  } = $props();

  function setTags(next: string[]) {
    value = next;
    onValueChange?.(next);
  }
  const remove = (tag: string) => setTags(value.filter((t) => t !== tag));
</script>

<div
  data-slot="tags-input"
  class={cn(
    "flex min-h-[var(--vb-studio-control-height,2.25rem)] w-full flex-wrap items-center gap-1 rounded-[var(--vb-studio-control-radius,0.625rem)] bg-[var(--vb-studio-input-background)] px-1.5 py-1.5 text-sm pointer-coarse:text-[16px] shadow-edge transition-[background-color,box-shadow] hover:bg-sidebar has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring has-[:focus-visible]:outline-solid has-[input:disabled]:pointer-events-none has-[input:disabled]:text-subtle-foreground",
    className,
  )}
>
  {#each value as tag (tag)}
    <TagsInputTag
      {tag}
      valid={validate?.(tag) ?? true}
      label={removeLabel(tag)}
      disabled={field.disabled}
      onremove={remove}
    />
  {/each}
  <TagsInputField {...field} bind:ref tags={value} ontags={setTags} />
</div>
