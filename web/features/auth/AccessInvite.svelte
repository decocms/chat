<script lang="ts">
  import type { AccessContext } from "../../../shared/schemas";
  import Button from "../../lib/studio/Button.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { authText, type AuthLanguage } from "./copy";
  import type { AccessView } from "./session";
  import { invitedText } from "./words";

  /** Somebody invited you to the room: you join it or you close the invite. */
  let {
    view,
    context,
    lang,
    answer,
  }: {
    view: AccessView;
    context: AccessContext;
    lang: AuthLanguage;
    answer: (yes: boolean) => void;
  } = $props();
  const join = () => answer(true);
  const decline = () => answer(false);
</script>

{#if view.declined}<p role="status" class="m-0 text-muted-foreground">
    {authText(lang, "inviteDeclined")}
  </p>{:else}<p class="m-0 break-words text-muted-foreground">
    {invitedText(lang, context)}
  </p>
  <div class="flex flex-wrap gap-2" data-invite-answer>
    <Button
      disabled={view.busy}
      aria-busy={view.busy || undefined}
      onclick={join}
      >{#if view.busy}<Spinner size="xs" />{/if}{authText(lang, "join")}</Button
    ><Button variant="outline" disabled={view.busy} onclick={decline}
      >{authText(lang, "declineInvite")}</Button
    >
  </div>{/if}
