<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import { SHEET_SIDES } from "./sheet";

  /** The button under a card ("Mandar mensagem", "Gerenciar"). `data-*` goes on the button. */
  let {
    sheet,
    text,
    onclick,
    ...data
  }: {
    sheet: boolean;
    text: string;
    onclick: () => void;
    [key: `data-${string}`]: string;
  } = $props();
</script>

{#if sheet}<!-- On the card's dark surface in both themes: a light button, over the foil. -->
  <div class={["relative z-20 w-full shrink-0 pt-2 pb-1", SHEET_SIDES]}>
    <Button
      {...data}
      size="lg"
      class="w-full bg-holo-foreground text-holo-from hover:bg-holo-foreground/90"
      {onclick}>{text}</Button
    >
  </div>{:else}<Button {...data} size="sm" class="mt-2 w-full" {onclick}
    >{text}</Button
  >{/if}
