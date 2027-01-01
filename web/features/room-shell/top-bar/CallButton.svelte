<script lang="ts">
  import { mergeProps } from "bits-ui";
  import Button from "../../../lib/studio/Button.svelte";
  import DropdownMenu from "../../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuTrigger from "../../../lib/studio/DropdownMenuTrigger.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import Tooltip from "../../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../../lib/studio/TooltipTrigger.svelte";
  import { HEADER_BUTTON, HEADER_COMPACT_LABEL } from "../shape";
  import { CALL, CALL_CHEVRON, CALL_MENU, MENU } from "./look";
  import { pressed } from "./pressed";
  import type { Translate } from "./types";

  /** A computer's call. */
  const {
    label,
    onstart,
    onplain,
    current,
    t,
  }: {
    /** The recorded call, in the menu. */
    label: string;
    onstart: () => void;
    /** A call that is not recorded. */
    onplain: (() => void) | undefined;
    current: () => boolean;
    t: Translate;
  } = $props();
  const start = (event: Event) => {
    if (pressed(event, current)) onstart();
  };
  const record = () => {
    if (current()) onstart();
  };
  const plain = () => {
    if (current()) onplain?.();
  };
</script>

{#snippet face()}
  <Icon icon="phone" />
  <span class={HEADER_COMPACT_LABEL}>{t("Call")}</span>
{/snippet}
<!-- One labelled "Ligar" button (Valls): with a call without recording, it opens a menu with the two calls; without it, it
     starts the call. Visible with its name, not in ⋮ (AGENTS.md, rule 14). -->
{#if onplain}<DropdownMenu>
    <Tooltip>
      <TooltipTrigger>
        {#snippet child({ props: tip })}<DropdownMenuTrigger>
            {#snippet child({ props: menu })}<Button
                {...mergeProps(tip, menu)}
                variant="ghost"
                size={HEADER_BUTTON}
                data-room-call-button
                aria-label={t("Call")}
                class={CALL_MENU}
                >{@render face()}<Icon
                  icon="chevron-down"
                  class={CALL_CHEVRON}
                /></Button
              >{/snippet}
          </DropdownMenuTrigger>{/snippet}
      </TooltipTrigger>
      <TooltipContent side="bottom">{t("Call")}</TooltipContent>
    </Tooltip>
    <DropdownMenuContent
      align="end"
      sideOffset={6}
      data-room-call-menu
      class={MENU}
      ><DropdownMenuItem data-room-call-item="record" onSelect={record}
        ><Icon icon="phone" />{label}</DropdownMenuItem
      ><DropdownMenuItem data-room-call-item="plain" onSelect={plain}
        ><Icon icon="video-recorder-off" />{t(
          "Call sem gravar",
        )}</DropdownMenuItem
      ></DropdownMenuContent
    ></DropdownMenu
  >{:else}<IconButton
    label={t("Call")}
    tooltipSide="bottom"
    variant="ghost"
    size={HEADER_BUTTON}
    data-room-call-button
    class={CALL}
    onclick={start}>{@render face()}</IconButton
  >{/if}
