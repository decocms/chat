<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Textarea from "../../../lib/studio/Textarea.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import { writeTo } from "./people";
  /** The first message to an email outside your rooms: it goes as a request, and opens when they accept. */
  let {
    email,
    draft = $bindable(),
    busy,
    lang,
    onsend,
    oncancel,
  }: {
    email: string;
    draft: string;
    busy: boolean;
    lang: HomeLanguage;
    onsend: (email: string, text: string) => void;
    oncancel: () => void;
  } = $props();
  const send = (event: SubmitEvent) => {
    event.preventDefault();
    if (draft.trim()) onsend(email, draft.trim());
  };
  const cancel = () => oncancel();
</script>

<form class="flex flex-col gap-2" onsubmit={send}>
  <p class="m-0 px-1 text-sm break-words">{writeTo(email, lang)}</p>
  <p class="m-0 px-1 text-xs text-muted-foreground">
    {homeText(lang, "requestNote")}
  </p>
  <Textarea
    bind:value={draft}
    rows={3}
    maxlength={2000}
    aria-label={homeText(lang, "firstMessage")}
    placeholder={homeText(lang, "firstMessage")}
    disabled={busy}
  />
  <div class="flex justify-end gap-1">
    <Button
      variant="ghost"
      size="sm"
      type="button"
      disabled={busy}
      onclick={cancel}>{homeText(lang, "cancel")}</Button
    ><Button
      size="sm"
      type="submit"
      disabled={busy || !draft.trim()}
      aria-busy={busy || undefined}>{homeText(lang, "sendRequest")}</Button
    >
  </div>
</form>
