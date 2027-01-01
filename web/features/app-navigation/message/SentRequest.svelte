<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  /** A message request of yours that waits for an answer, with Cancelar. */
  let {
    email,
    busy,
    lang,
    ondismiss,
  }: {
    email: string;
    busy: boolean;
    lang: HomeLanguage;
    ondismiss?: (email: string) => Promise<void>;
  } = $props();
  const dismiss = () => ondismiss?.(email);
</script>

<li data-sent-request={email} class="flex items-center gap-2 px-2 py-1">
  <Avatar subject={{ kind: "person", email }} size="sm" /><span
    class="min-w-0 flex-1"
    ><span class="block truncate text-sm">{email}</span><span
      class="block truncate text-xs text-muted-foreground"
      >{homeText(lang, "waitingAnswer")}</span
    ></span
  ><Button
    variant="ghost"
    size="xs"
    disabled={busy || !ondismiss}
    onclick={dismiss}>{homeText(lang, "cancel")}</Button
  >
</li>
