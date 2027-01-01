<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Popover from "../../../lib/studio/Popover.svelte";
  import PopoverContent from "../../../lib/studio/PopoverContent.svelte";
  /** "Citar na resposta" over the passage you selected. It does not take the focus, so the selection stays. */
  let {
    rect,
    lang,
    onquote,
    onclose,
  }: {
    /** Where the passage is. */
    rect: DOMRect;
    lang: string;
    onquote: () => void;
    onclose: () => void;
  } = $props();
  const anchorAt = (box: DOMRect) => ({ getBoundingClientRect: () => box });
  const change = (open: boolean) => {
    if (!open) onclose();
  };
  const stay = (event: Event) => event.preventDefault();
</script>

<Popover open onOpenChange={change}
  ><PopoverContent
    customAnchor={anchorAt(rect)}
    side="top"
    sideOffset={6}
    class="w-auto p-1"
    data-doc-quote
    onOpenAutoFocus={stay}
    onCloseAutoFocus={stay}
    ><Button variant="ghost" size="sm" onpointerdown={stay} onclick={onquote}
      ><Icon icon="align-left" size={16} />{lang === "en"
        ? "Quote in reply"
        : "Citar na resposta"}</Button
    ></PopoverContent
  ></Popover
>
