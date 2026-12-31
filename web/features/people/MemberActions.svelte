<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { quietAction } from "./look";
  import MemberMenu from "./MemberMenu.svelte";
  import { canRemove } from "./model";
  import type { Panel } from "./panel.svelte";
  import { removePersonText } from "./words";

  /** The end of a person's row: a phone's ⋮, or the button that takes them out of the room (or cancels the invite). */
  let {
    email,
    pending,
    busy,
    panel,
  }: {
    email: string;
    pending: boolean;
    busy: boolean;
    panel: Panel;
  } = $props();
  const given = $derived(panel.props);
  const removable = $derived(canRemove(given.room, email));
  const remove = (event: MouseEvent & { currentTarget: HTMLElement }) =>
    panel.askToRemove(email, event.currentTarget);
</script>

{#if given.members && !pending && given.phone}{#if email !== given.room.me && (given.onopen || removable)}<MemberMenu
      {email}
      {removable}
      {busy}
      {panel}
    />{/if}{:else if given.members && !pending}<!-- The remove button keeps its place on every row, so the
         row does not move on hover; never on your own row (Pamela, mock "B" v3). -->
  <span data-remove-slot class="flex size-6 shrink-0"
    >{#if removable}<IconButton
        variant="ghost-destructive"
        size="icon-xs"
        class="invisible group-hover/member:visible group-focus-within/member:visible focus-visible:visible [@media(hover:none)]:visible"
        data-remove={email}
        label={given.vb.t("Remover da sala")}
        tooltipSide="bottom"
        disabled={busy}
        onclick={remove}><Icon icon="user-minus-01" /></IconButton
      >{/if}</span
  >{:else if removable}<IconButton
    variant="ghost-destructive"
    size="icon-xs"
    class={quietAction}
    data-remove={email}
    label={pending
      ? given.vb.t("Cancelar convite")
      : removePersonText(email, given.vb.t)}
    disabled={busy}
    onclick={remove}><Icon icon="x" /></IconButton
  >{/if}
