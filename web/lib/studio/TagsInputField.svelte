<script lang="ts" module>
  const DEFAULT_DELIMITERS = [",", ";", "\n"];
</script>

<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements";
  import { newTags } from "./tags-input";

  /** The text of a TagsInput that is not a tag yet. */
  let {
    tags,
    delimiters = DEFAULT_DELIMITERS,
    ontags,
    ref = $bindable(null),
    "aria-label": label,
    ...rest
  }: Omit<
    HTMLInputAttributes,
    "value" | "style" | "class" | "children" | "files"
  > & {
    tags: string[];
    /** Characters that end a tag while typing or pasting. Enter always does. */
    delimiters?: string[];
    ontags: (tags: string[]) => void;
    ref?: HTMLInputElement | null;
  } = $props();

  let draft = $state("");

  function add(text: string) {
    const next = newTags(text, delimiters, tags);
    if (next.length > 0) ontags([...tags, ...next]);
  }
  function commitDraft() {
    add(draft);
    draft = "";
  }
  const endOrRemoveTag: typeof rest.onkeydown = (event) => {
    rest.onkeydown?.(event);
    if (event.defaultPrevented) return;
    if (event.key === "Enter" || delimiters.includes(event.key)) {
      if (!draft.trim()) return;
      event.preventDefault();
      commitDraft();
    } else if (event.key === "Backspace" && !draft && tags.length > 0) {
      ontags(tags.slice(0, -1));
    }
  };
  const endTag: typeof rest.onblur = (event) => {
    rest.onblur?.(event);
    if (draft.trim()) commitDraft();
  };
  const splitPasted: typeof rest.onpaste = (event) => {
    rest.onpaste?.(event);
    if (event.defaultPrevented) return;
    const text = event.clipboardData?.getData("text") ?? "";
    if (!delimiters.some((d) => text.includes(d))) return;
    event.preventDefault();
    add(text);
  };
</script>

<input
  bind:this={ref}
  data-slot="tags-input-input"
  aria-label={label}
  {...rest}
  bind:value={draft}
  onkeydown={endOrRemoveTag}
  onblur={endTag}
  onpaste={splitPasted}
  placeholder={tags.length === 0 ? rest.placeholder : undefined}
  class="min-w-[8ch] flex-1 bg-transparent px-1.5 outline-none placeholder:text-subtle-foreground"
/>
