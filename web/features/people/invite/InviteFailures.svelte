<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import { failuresText } from "./words";

  /** The invites that did not go out, and why. */
  let {
    failures,
    t,
  }: { failures: Readonly<Record<string, string>>; t: ChatBridge["t"] } =
    $props();
  const failed = $derived(Object.entries(failures));
</script>

{#if failed.length}<div
    role="alert"
    data-invite-failures
    class="flex gap-2.5 rounded-lg bg-destructive/10 px-3 py-2.5 text-destructive-text"
  >
    <Icon icon="alert-circle" size={16} class="mt-0.5 shrink-0" />
    <div class="min-w-0">
      <p class="m-0 font-medium">
        {failuresText(failed.length, t)}
      </p>
      {#each failed as [email, reason] (email)}<p
          class="m-0 break-words"
          data-invite-failure={email}
        >
          {email}: {reason}
        </p>{/each}
    </div>
  </div>{/if}
