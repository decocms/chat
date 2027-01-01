<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import { createApplicationCopy } from "../../application/copy";
  import type { HomeLanguage } from "../../home/copy";
  import RailButton from "../RailButton.svelte";
  import { railNames } from "../railNames";
  import { railNamesShortcut } from "../shortcut";
  /** ◧ shows or hides the rooms' names (⌘⇧D), the same icon as the threads bar's ◧ (chat-desktop #468). */
  let { lang, named }: { lang: HomeLanguage; named: boolean } = $props();
  const t = $derived(createApplicationCopy(lang));
  const toggle = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (event.currentTarget.isConnected) railNames.toggle("button");
  };
</script>

<span class={cn("flex max-md:hidden", named && "ml-auto")}
  ><RailButton
    icon="layout-left"
    label={t(named ? "Esconder nomes" : "Mostrar nomes")}
    hint={railNamesShortcut}
    pressed={named}
    side={named ? "top" : "right"}
    data-rail-names
    onclick={toggle}
  /></span
>
