<script lang="ts">
  import { untrack } from "svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import InputGroup from "../../../lib/studio/InputGroup.svelte";
  import InputGroupAddon from "../../../lib/studio/InputGroupAddon.svelte";
  import InputGroupInput from "../../../lib/studio/InputGroupInput.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import { welcomeText, type WelcomeCopyKey } from "../copy";
  import type { Mail } from "./mail.svelte";
  /** One inline row of emails, which has the focus when it opens. */
  let { lang, mail }: { lang: ApplicationLanguage; mail: Mail } = $props();
  const say = (key: WelcomeCopyKey) => welcomeText(lang, key);
  let field = $state.raw<HTMLInputElement | null>(null);
  const focus = () => field?.focus();
  $effect(() => untrack(focus));
  const send = (event: SubmitEvent) => {
    event.preventDefault();
    void mail.send();
  };
</script>

<form id="welcome-invite-mail" class="flex flex-col gap-1.5" onsubmit={send}>
  <div class="flex gap-2">
    <InputGroup>
      <InputGroupAddon class="pr-0"><Icon icon="mail-01" /></InputGroupAddon
      ><InputGroupInput
        bind:ref={field}
        bind:value={mail.emails}
        type="text"
        inputmode="email"
        autocomplete="off"
        aria-label={say("inviteEmails")}
        aria-invalid={mail.result && !mail.result.ok ? true : undefined}
        placeholder={say("invitePlaceholder")}
      />
    </InputGroup>
    <Button
      type="submit"
      variant="outline"
      class="h-9"
      disabled={mail.sending || !mail.emails.trim()}
      aria-busy={mail.sending || undefined}
      >{#if mail.sending}<Spinner size="xs" />{/if}{say("inviteSend")}</Button
    >
  </div>
  {#if mail.result}<p
      role={mail.result.ok ? "status" : "alert"}
      class={[
        "m-0 text-xs",
        mail.result.ok ? "text-success" : "text-destructive-text",
      ]}
    >
      {mail.result.text}
    </p>{/if}
</form>
