<script lang="ts">
  import Alert from "../../lib/studio/Alert.svelte";
  import AlertDescription from "../../lib/studio/AlertDescription.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { OrgsText } from "./copy";
  /**
   * The invite dialog's warning when an email is not in the room's org: they join as external (Meet's "External";
   * Viktor, 1:35:34: the people in a room who are not members of its org stay, as guests). One line, over the send
   * button, so nobody invites someone from outside without seeing it.
   */
  let {
    externals,
    org,
    text,
  }: {
    externals: readonly string[];
    /** The room's org name. */
    org: string;
    text: OrgsText;
  } = $props();
</script>

{#if externals.length}<Alert variant="warning" data-invite-external>
    <Icon icon="globe-01" />
    <AlertDescription
      >{externals.length === 1
        ? text("externalWarningOne", { email: externals[0]!, org })
        : text("externalWarningMany", {
            n: externals.length,
            org,
          })}</AlertDescription
    >
  </Alert>{/if}
