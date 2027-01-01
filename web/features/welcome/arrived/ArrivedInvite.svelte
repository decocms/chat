<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import type { PeopleRoom } from "../../people/model";
  import { welcomeText, type WelcomeCopyKey } from "../copy";
  import InviteMail from "./InviteMail.svelte";
  import { createMail } from "./mail.svelte";
  /** Who to bring in: the room's link, and the emails. */
  let {
    lang,
    link,
    room,
  }: { lang: ApplicationLanguage; link: string; room: PeopleRoom } = $props();
  const say = (key: WelcomeCopyKey) => welcomeText(lang, key);
  const mail = createMail(() => ({ room, lang }));
  let mailOpen = $state(false);
  function toggleMail() {
    mailOpen = !mailOpen;
    mail.forget();
  }
  // "Copiar link de convite" → "Copiado" for 2 s.
  let copied = $state<"idle" | "done" | "failed">("idle");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => clearTimeout(timer);
  $effect(() => stop);
  async function copyLink() {
    stop();
    try {
      if (!navigator.clipboard) throw Error("unavailable");
      await navigator.clipboard.writeText(link);
      copied = "done";
      timer = setTimeout(() => (copied = "idle"), 2000);
    } catch {
      copied = "failed";
    }
  }
</script>

<div class="flex min-w-0 flex-col gap-3" data-welcome-invite>
  <div class="flex flex-col gap-0.5">
    <p class="m-0 font-medium">{say("inviteTitle")}</p>
    <p class="m-0 text-xs text-muted-foreground">{say("inviteNote")}</p>
  </div>
  <div class="flex flex-wrap gap-2">
    <Button
      variant="outline"
      class="min-w-49"
      aria-live="polite"
      data-welcome-copy={copied}
      onclick={copyLink}
      ><Icon
        icon={copied === "done" ? "check" : "link-01"}
        class={copied === "done" ? "text-success" : undefined}
      />{say(copied === "done" ? "inviteCopied" : "inviteCopy")}</Button
    >
    <Button
      variant="outline"
      class={mailOpen ? "bg-accent" : undefined}
      aria-expanded={mailOpen}
      aria-controls="welcome-invite-mail"
      data-welcome-mail
      onclick={toggleMail}><Icon icon="mail-01" />{say("inviteEmail")}</Button
    >
  </div>
  {#if copied === "failed"}<code
      class="rounded-control bg-muted px-2 py-1 font-mono text-xs break-all select-all"
      >{link}</code
    >{/if}
  {#if mailOpen}<InviteMail {lang} {mail} />{/if}
</div>
