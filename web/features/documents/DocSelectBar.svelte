<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import {
    BLOCK_COMMANDS,
    chooseBlock,
    closeSelect,
    selectBar,
    type BlockId,
  } from "./block";
  let { t }: { t: (key: string) => string } = $props();
  const selectAnchor = {
    getBoundingClientRect: (): DOMRect => {
      const bar = $selectBar;
      const box = {
        x: bar.left,
        y: bar.top,
        width: 0,
        height: Math.max(0, bar.bottom - bar.top),
      };
      return {
        ...box,
        top: bar.top,
        left: bar.left,
        right: bar.left,
        bottom: bar.bottom,
        toJSON: () => box,
      };
    },
  };
  function label(id: BlockId) {
    if (id === "text") return t("Texto");
    if (id === "title") return t("Título");
    if (id === "subtitle") return t("Subtítulo");
    if (id === "list") return t("Lista");
    if (id === "quote") return t("Citação");
    return t("Código");
  }
</script>

<Popover
  bind:open={
    () => $selectBar.open,
    (next) => {
      if (!next) closeSelect();
    }
  }
  >{#if $selectBar.open}<PopoverContent
      customAnchor={selectAnchor}
      side="top"
      align="start"
      sideOffset={4}
      collisionPadding={8}
      updatePositionStrategy="always"
      trapFocus={false}
      escapeKeydownBehavior="ignore"
      onOpenAutoFocus={(event) => event.preventDefault()}
      onCloseAutoFocus={(event) => event.preventDefault()}
      data-doc-select-bar
      class="border-0 bg-transparent p-0 shadow-none"
    >
      <div
        id="doc-select-bar"
        role="toolbar"
        aria-label={t("Editar bloco")}
        class="bg-glass shadow-glass-panel flex items-center gap-0.5 rounded-2xl p-1.5 backdrop-blur-[32px]"
      >
        {#each BLOCK_COMMANDS as command (command.id)}
          <IconButton
            label={label(command.id)}
            tooltipSide="top"
            size="icon-sm"
            aria-pressed={$selectBar.kind === command.id}
            class={$selectBar.kind === command.id
              ? "bg-accent text-foreground"
              : "text-muted-foreground hover:text-foreground"}
            onmousedown={(event) => event.preventDefault()}
            onclick={() => chooseBlock(command.id)}
            ><Icon icon={command.icon} size={18} /></IconButton
          >
        {/each}
      </div>
    </PopoverContent>{/if}
</Popover>
