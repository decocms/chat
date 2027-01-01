<script lang="ts">
  import type { Translate } from "../../../lib/translate";
  import type { TitleRename } from "./rename.svelte";
  /** The field takes the title's place: the same gap, the pencil kept but invisible, so nothing moves on x (Gimenes
   *  #12170). No ring, border or background: plain text with a caret (Gimenes #12175). */
  let { rename, t }: { rename: TitleRename; t: Translate } = $props();
  function keydown(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      rename.save();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      void rename.cancel();
    }
  }
</script>

<span data-thread-title-field class="flex h-6 min-w-0 items-center gap-1"
  ><input
    bind:this={rename.field}
    bind:value={rename.draft}
    data-thread-title-input
    aria-label={t("Nome da thread")}
    maxlength={200}
    autocomplete="off"
    class="m-0 h-6 min-w-2 max-w-full rounded-none border-0 bg-transparent p-0 font-sans text-sm font-medium text-foreground [field-sizing:content] outline-none"
    onkeydown={keydown}
    onblur={rename.save}
  /><span
    aria-hidden="true"
    class="invisible size-5 shrink-0 [@media(hover:none)]:hidden"
  ></span></span
>
