<script lang="ts">
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuTrigger from "../../lib/studio/DropdownMenuTrigger.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { studioType } from "../../lib/components/type";
  import { cn } from "../../lib/studio/cn";
  import type { Panel } from "./panel.svelte";
  import { moreActionsText, openChatText } from "./words";

  /** A phone: ⋮ with the row's two actions, as on iOS and Android (Pamela, mock "B" v3). */
  let {
    email,
    removable,
    busy,
    panel,
  }: {
    email: string;
    removable: boolean;
    busy: boolean;
    panel: Panel;
  } = $props();
  const given = $derived(panel.props);
  const label = $derived(panel.label(email));
  const open = () => void panel.open(email);
  const remove = () => panel.askFromMenu(email);
</script>

<DropdownMenu>
  <DropdownMenuTrigger>
    {#snippet child({ props })}<IconButton
        {...props}
        size="icon-sm"
        class="shrink-0 text-muted-foreground"
        data-person-menu={email}
        label={moreActionsText(label, given.vb.t)}
        ><Icon icon="dots-vertical" /></IconButton
      >{/snippet}
  </DropdownMenuTrigger>
  <DropdownMenuContent
    align="end"
    sideOffset={4}
    data-person-actions={email}
    class={cn(studioType, "w-60")}
  >
    {#if given.onopen}<DropdownMenuItem onSelect={open}
        ><Icon icon="message-circle-01" />{openChatText(
          label,
          given.vb.t,
        )}</DropdownMenuItem
      >{/if}
    {#if removable}<DropdownMenuItem
        variant="destructive"
        data-remove={email}
        disabled={busy}
        onSelect={remove}
        ><Icon icon="user-minus-01" />{given.vb.t(
          "Remover da sala",
        )}</DropdownMenuItem
      >{/if}
  </DropdownMenuContent>
</DropdownMenu>
