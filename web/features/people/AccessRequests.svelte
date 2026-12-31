<script lang="ts">
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import AccessRequest from "./AccessRequest.svelte";
  import type { Panel } from "./panel.svelte";
  import type { PeopleState } from "./session";

  /** "Pedindo pra entrar": people outside who asked for this room. */
  let { panel, view }: { panel: Panel; view: PeopleState } = $props();
  const requests = $derived(panel.props.room.requests);
</script>

{#if requests?.length}<div class="mb-6 space-y-0.5">
    <SectionHeader title={panel.props.vb.t("Pedindo pra entrar")} level={4} />
    {#each requests as access (access.email)}<AccessRequest
        {access}
        busy={!!view.pending[access.email]}
        {panel}
      />{/each}
  </div>{/if}
