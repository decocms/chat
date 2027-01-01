<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import SectionHeader from "../../room-sidebar/SectionHeader.svelte";
  import type { PeopleRoom, PersonToRemove } from "../model";
  import type { PeopleState } from "../session";
  import AccessRequest from "./AccessRequest.svelte";

  /** "Pedindo pra entrar": people outside who asked for this room. */
  let {
    room,
    vb,
    view,
    onapprove,
    onrefuse,
  }: {
    room: PeopleRoom;
    vb: Pick<ChatBridge, "t" | "ago" | "avatarVersion">;
    view: PeopleState;
    onapprove: (email: string) => void;
    onrefuse: (person: PersonToRemove, button: HTMLElement) => void;
  } = $props();
</script>

{#if room.requests?.length}<div class="mb-6 space-y-0.5">
    <SectionHeader title={vb.t("Pedindo pra entrar")} level={4} />
    {#each room.requests as access (access.email)}<AccessRequest
        {access}
        busy={!!view.pending[access.email]}
        {vb}
        {onapprove}
        {onrefuse}
      />{/each}
  </div>{/if}
