<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import DropdownMenu from "../../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuTrigger from "../../../lib/studio/DropdownMenuTrigger.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { studioType } from "../../../lib/components/type";
  import { cn } from "../../../lib/studio/cn";
  import { moreActionsText, openChatText } from "./words";

  /** A phone: ⋮ with the row's two actions, as on iOS and Android (Pamela, mock "B" v3). */
  let {
    email,
    label,
    removable,
    busy,
    t,
    onopen,
    onremove,
  }: {
    email: string;
    label: string;
    removable: boolean;
    busy: boolean;
    t: ChatBridge["t"];
    /** Opens your DM with them. None: no such action. */
    onopen?: () => void;
    /** `button`: the ⋮. The menu's item is gone when the question closes, so the focus goes back to the ⋮. */
    onremove: (button: HTMLElement) => void;
  } = $props();
  let trigger = $state.raw<HTMLButtonElement | null>(null);
  const remove = () => {
    if (trigger) onremove(trigger);
  };
</script>

<DropdownMenu>
  <DropdownMenuTrigger>
    {#snippet child({ props })}<IconButton
        {...props}
        bind:ref={trigger}
        size="icon-sm"
        class="shrink-0 text-muted-foreground"
        data-person-menu={email}
        label={moreActionsText(label, t)}
        ><Icon icon="dots-vertical" /></IconButton
      >{/snippet}
  </DropdownMenuTrigger>
  <DropdownMenuContent
    align="end"
    sideOffset={4}
    data-person-actions={email}
    class={cn(studioType, "w-60")}
  >
    {#if onopen}<DropdownMenuItem onSelect={onopen}
        ><Icon icon="message-circle-01" />{openChatText(
          label,
          t,
        )}</DropdownMenuItem
      >{/if}
    {#if removable}<DropdownMenuItem
        variant="destructive"
        data-remove={email}
        disabled={busy}
        onSelect={remove}
        ><Icon icon="user-minus-01" />{t("Remover da sala")}</DropdownMenuItem
      >{/if}
  </DropdownMenuContent>
</DropdownMenu>
