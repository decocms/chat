<script lang="ts">
  // "Mandar feedback" in the guide menu (Pamela, deco.chat b1e9be13fb69 thread b4b2017f): kind, text, send; then
  // the same dialog says it arrived, with Dex (Figueiredo's style), and "Ver no chat" opens your copy.
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import ToggleGroup from "../../lib/studio/ToggleGroup.svelte";
  import ToggleGroupItem from "../../lib/studio/ToggleGroupItem.svelte";
  import { FEEDBACK_TEXT_MAX } from "../../../shared/schemas";
  import { feedbackCopy } from "./copy";
  import { feedbackVia, sendFeedback, type FeedbackKind } from "./api";

  let {
    open = $bindable(false),
    lang,
    onSeeInChat,
  }: {
    open?: boolean;
    lang: "pt" | "en";
    /** Opens your Inbox's chat, where the copy went. */
    onSeeInChat?: () => void;
  } = $props();

  const t = $derived(feedbackCopy(lang));
  const kinds: FeedbackKind[] = ["problem", "idea", "praise"];
  let kind = $state<FeedbackKind>("problem"),
    text = $state(""),
    phase = $state<"edit" | "sending" | "sent">("edit"),
    error = $state(""),
    clientId = "";
  const placeholder = $derived(
    kind === "idea"
      ? t.placeholderIdea
      : kind === "praise"
        ? t.placeholderPraise
        : t.placeholderProblem,
  );

  // Each opening is a new send: the text and the state start over, and a retry keeps the same client id.
  $effect(() => {
    if (open) {
      kind = "problem";
      text = "";
      phase = "edit";
      error = "";
      clientId = crypto.randomUUID().replace(/-/g, "");
    }
  });

  async function send(event: SubmitEvent) {
    event.preventDefault();
    if (phase !== "edit" || !text.trim()) return;
    phase = "sending";
    error = "";
    try {
      await sendFeedback({
        kind,
        text: text.trim().slice(0, FEEDBACK_TEXT_MAX),
        via: feedbackVia(),
        page: location.pathname.slice(0, 300),
        client_id: clientId,
      });
      phase = "sent";
    } catch (e) {
      phase = "edit";
      error = e instanceof Error && e.message === "429" ? t.limited : t.failed;
    }
  }
</script>

<TitledDialog
  bind:open
  title={phase === "sent" ? t.receivedTitle : t.title}
  description={phase === "sent" ? undefined : t.description}
  closeLabel={t.close}
  class="max-w-md"
>
  {#if phase === "sent"}
    <div class="grid gap-4" data-feedback-sent>
      <img
        src="/feedback/dex.jpg"
        alt={t.dexAlt}
        class="aspect-[4/3] w-full rounded-xl object-cover"
      />
      <p class="m-0 text-sm text-muted-foreground">{t.received}</p>
      <div class="flex justify-end gap-2">
        <Button variant="outline" onclick={() => (open = false)}
          >{t.close}</Button
        >
        {#if onSeeInChat}<Button
            onclick={() => {
              open = false;
              onSeeInChat?.();
            }}>{t.seeInChat}</Button
          >{/if}
      </div>
    </div>
  {:else}
    <form class="grid gap-4" onsubmit={send} data-feedback-form>
      <div class="flex items-center justify-between gap-3">
        <span id="feedback-kind" class="text-sm font-medium">{t.kind}</span>
        <ToggleGroup
          type="single"
          variant="segmented"
          aria-labelledby="feedback-kind"
          bind:value={
            () => kind,
            (next) => {
              if (next) kind = next as FeedbackKind;
            }
          }
          >{#each kinds as option (option)}<ToggleGroupItem value={option}
              >{t[option]}</ToggleGroupItem
            >{/each}</ToggleGroup
        >
      </div>
      <Textarea
        bind:value={text}
        {placeholder}
        rows={5}
        maxlength={FEEDBACK_TEXT_MAX}
        disabled={phase === "sending"}
        aria-label={t.title}
        class="min-h-28"
      />
      <p class="m-0 text-xs leading-4 text-muted-foreground">{t.note}</p>
      {#if error}<p class="m-0 text-xs text-destructive" role="alert">
          {error}
        </p>{/if}
      <div class="flex justify-end gap-2">
        <Button type="button" variant="outline" onclick={() => (open = false)}
          >{t.cancel}</Button
        >
        <Button type="submit" disabled={!text.trim() || phase === "sending"}
          >{phase === "sending" ? t.sending : t.send}</Button
        >
      </div>
    </form>
  {/if}
</TitledDialog>
