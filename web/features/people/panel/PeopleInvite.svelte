<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import SectionHeader from "../../room-sidebar/SectionHeader.svelte";
  import type { PeopleRoom } from "../model";
  import WhoMayEnter from "./WhoMayEnter.svelte";

  /** "Convidar pessoas": the `+` of the section's title, or the members pane's card with who may walk in. */
  let {
    room,
    members = false,
    t,
    oninvite,
  }: {
    room: PeopleRoom;
    members?: boolean;
    t: ChatBridge["t"];
    oninvite: (event: MouseEvent) => void;
  } = $props();
</script>

{#if members}<!-- Inviting and who may walk in, one card of rows like the account settings. -->
  <div
    data-people-access
    class="mb-4 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card"
  >
    <Button
      variant="ghost"
      class="h-10 w-full justify-start rounded-none px-3 font-normal has-[>svg]:px-3"
      data-invite-toggle
      aria-haspopup="dialog"
      onclick={oninvite}
      ><Icon icon="user-plus-01" size={16} class="text-muted-foreground" />{t(
        "Convidar pessoas",
      )}</Button
    ><WhoMayEnter {room} {t} class="px-3" />
  </div>{:else}
  <SectionHeader title={t("Equipe")}>
    {#snippet action()}<IconButton
        size="icon-xs"
        tooltipSide="bottom"
        label={t("Convidar pessoas")}
        data-invite-toggle
        aria-haspopup="dialog"
        onclick={oninvite}><Icon icon="plus" /></IconButton
      >{/snippet}
  </SectionHeader>
{/if}
