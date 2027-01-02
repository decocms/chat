<script lang="ts">
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { backCloses } from "../../phone-bar/backCloses.svelte";
  import type { FieldParts } from "./field.svelte";
  import FieldIcon from "./FieldIcon.svelte";
  import { MORE_MENU, moreButton } from "./look";
  import type { ChatFieldProps } from "./types";
  /** The + on the left, and its menu. */
  let {
    field,
    pill,
    menu,
    textarea,
    t,
  }: {
    field: FieldParts;
    /** The field is in the phone's pill. */
    pill: boolean;
    menu: ChatFieldProps["menu"];
    textarea: HTMLTextAreaElement | null;
    t: ChatFieldProps["t"];
  } = $props();
  const menus = $derived(field.menus);
  backCloses(
    () => menus.open,
    () => menus.close(),
  );
  const dictate = $derived(
    field.dictation.speech.supported ? field.dictation.start : undefined,
  );
  /** With the field in use, a press keeps the keyboard of a phone open. */
  const press = (event: Event) => {
    if (document.activeElement === textarea) event.preventDefault();
  };
</script>

<IconButton
  label={t("Mais opções")}
  size="icon"
  class={moreButton(pill)}
  data-composer-more
  aria-haspopup="menu"
  aria-expanded={menus.open}
  disabled={field.off}
  onpointerdown={press}
  onkeydown={menus.buttonKey}
  onclick={menus.toggle}><FieldIcon icon="plus" {pill} /></IconButton
>
{#if menus.open}<div
    bind:this={menus.node}
    role="menu"
    tabindex="-1"
    class={MORE_MENU}
    onkeydown={menus.keydown}
  >
    {@render menu(menus.close, dictate)}
  </div>{/if}
