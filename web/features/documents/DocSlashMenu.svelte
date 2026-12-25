<script lang="ts">
  import ComposerSuggestion from "../../lib/studio/ComposerSuggestion.svelte";
  import ComposerSuggestions from "../../lib/studio/ComposerSuggestions.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import {
    chooseSlash,
    dismissSlash,
    slashCommand,
    slashMenu,
    type SlashId,
  } from "./slash";
  let { t }: { t: (key: string) => string } = $props();
  const slashAnchor = {
    getBoundingClientRect: (): DOMRect => {
      const menu = $slashMenu;
      const box = {
        x: menu.left,
        y: menu.top,
        width: 0,
        height: Math.max(0, menu.bottom - menu.top),
      };
      return {
        ...box,
        top: menu.top,
        left: menu.left,
        right: menu.left,
        bottom: menu.bottom,
        toJSON: () => box,
      };
    },
  };
  function label(id: SlashId) {
    if (id === "title") return t("Título");
    if (id === "subtitle") return t("Subtítulo");
    if (id === "list") return t("Lista");
    if (id === "quote") return t("Citação");
    if (id === "table") return t("Tabela");
    if (id === "code") return t("Código");
    return t("Diagrama");
  }
</script>

<Popover
  bind:open={
    () => $slashMenu.open,
    (next) => {
      if (!next) dismissSlash();
    }
  }
  >{#if $slashMenu.open}<PopoverContent
      customAnchor={slashAnchor}
      side="bottom"
      align="start"
      sideOffset={4}
      collisionPadding={8}
      updatePositionStrategy="always"
      trapFocus={false}
      escapeKeydownBehavior="ignore"
      onOpenAutoFocus={(event) => event.preventDefault()}
      onCloseAutoFocus={(event) => event.preventDefault()}
      data-doc-slash-menu
      class="w-56 border-0 bg-transparent p-0 shadow-none"
    >
      <ComposerSuggestions id="doc-slash-menu" aria-label={t("Inserir bloco")}>
        {#each $slashMenu.ids as id, i (id)}
          {@const item = slashCommand(id)}
          <ComposerSuggestion
            id="doc-slash-{id}"
            active={i === $slashMenu.index}
            title={label(id)}
            onmousedown={(event) => event.preventDefault()}
            onclick={() => chooseSlash(id)}
            >{#snippet icon()}<Icon
                icon={item.icon}
              />{/snippet}</ComposerSuggestion
          >
        {/each}
      </ComposerSuggestions>
    </PopoverContent>{/if}
</Popover>
