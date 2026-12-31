<script lang="ts">
  // "Mandar feedback" in the guide menu, as the approved mock (Pamela, deco.chat b1e9be13fb69 thread b4b2017f,
  // msgs 10620 and 10716): kind, text, prints and videos, "Incluir versão e sistema"; then the same dialog shows Dex
  // edge to edge on top, as the mock (Pamela msg 10806), and "Ver no chat" opens your copy. Prints and videos: a
  // button while there are none, then a "+" tile after the thumbnails (Slack, Linear, Notion); paste and drop work too.
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import { registerDialog } from "../../lib/studio/dialogController";
  import Button from "../../lib/studio/Button.svelte";
  import Checkbox from "../../lib/studio/Checkbox.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import ToggleGroup from "../../lib/studio/ToggleGroup.svelte";
  import ToggleGroupItem from "../../lib/studio/ToggleGroupItem.svelte";
  import { studioType } from "../../lib/components/type";
  import { cn } from "../../lib/studio/utils";
  import {
    FEEDBACK_FILES_MAX,
    FEEDBACK_TEXT_MAX,
    isFeedbackFileType,
  } from "../../../shared/schemas";
  import { feedbackCopy } from "./copy";
  import {
    feedbackSystem,
    feedbackVia,
    sendFeedback,
    uploadFeedbackFile,
    type FeedbackKind,
  } from "./api";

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

  type Attachment = {
    key: string;
    name: string;
    video: boolean;
    preview: string | null;
    id: string | null;
    error: string;
  };

  const t = $derived(feedbackCopy(lang));
  const kinds: FeedbackKind[] = ["problem", "idea", "praise"];
  const system = feedbackSystem();
  let kind = $state<FeedbackKind>("problem"),
    text = $state(""),
    withSystem = $state(true),
    files = $state<Attachment[]>([]),
    phase = $state<"edit" | "sending" | "sent">("edit"),
    error = $state(""),
    clientId = "",
    picker = $state<HTMLInputElement | null>(null);
  const uploading = $derived(files.some((f) => !f.id && !f.error));
  const placeholder = $derived(
    kind === "idea"
      ? t.placeholderIdea
      : kind === "praise"
        ? t.placeholderPraise
        : t.placeholderProblem,
  );

  const drop = (list: Attachment[]) => {
    for (const f of list) if (f.preview) URL.revokeObjectURL(f.preview);
  };
  // Each opening is a new send: the text, the files and the state start over; a retry keeps the same client id.
  $effect(() => {
    if (!open) return;
    kind = "problem";
    text = "";
    withSystem = true;
    files = [];
    phase = "edit";
    error = "";
    clientId = crypto.randomUUID().replace(/-/g, "");
    const off = registerDialog(() => (open = false));
    return () => {
      off();
      drop(files);
    };
  });

  // A file dropped anywhere while the dialog is open is the dialog's, on its form, its edges or the dim around it, in
  // every state: with no one to take it, the browser would open the file in the app's place. It attaches only while
  // the feedback is being written (`add`).
  $effect(() => {
    if (!open) return;
    const over = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = phase === "edit" ? "copy" : "none";
    };
    const dropped = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      void add(event.dataTransfer.files);
    };
    document.addEventListener("dragover", over);
    document.addEventListener("drop", dropped);
    return () => {
      document.removeEventListener("dragover", over);
      document.removeEventListener("drop", dropped);
    };
  });

  /** Attaches a pick, a paste or a drop. Refused once it is being sent: it would go up and stay out of the feedback. */
  async function add(list: FileList | null) {
    if (!list?.length || phase !== "edit") return;
    error = "";
    for (const file of Array.from(list)) {
      if (files.length >= FEEDBACK_FILES_MAX) {
        error = t.tooMany;
        break;
      }
      if (!isFeedbackFileType(file.type)) {
        error = t.onlyMedia;
        continue;
      }
      const item: Attachment = {
        key: crypto.randomUUID(),
        name: file.name,
        video: file.type.startsWith("video/"),
        preview: file.type.startsWith("image/")
          ? URL.createObjectURL(file)
          : null,
        id: null,
        error: "",
      };
      files = [...files, item];
      uploadFeedbackFile(file)
        .then((id) => {
          files = files.map((f) => (f.key === item.key ? { ...f, id } : f));
        })
        .catch((e: unknown) => {
          files = files.map((f) =>
            f.key === item.key
              ? {
                  ...f,
                  error:
                    e instanceof Error && e.message === "413"
                      ? t.tooBig
                      : t.uploadFailed,
                }
              : f,
          );
        });
    }
  }

  function remove(key: string) {
    const gone = files.find((f) => f.key === key);
    if (gone) drop([gone]);
    files = files.filter((f) => f.key !== key);
  }

  async function send(event: SubmitEvent) {
    event.preventDefault();
    if (phase !== "edit" || !text.trim() || uploading) return;
    phase = "sending";
    error = "";
    try {
      await sendFeedback({
        kind,
        text: text.trim().slice(0, FEEDBACK_TEXT_MAX),
        via: feedbackVia(),
        page: location.pathname.slice(0, 300),
        system: withSystem ? system : undefined,
        files: files.flatMap((f) => (f.id ? [f.id] : [])),
        client_id: clientId,
      });
      phase = "sent";
    } catch (e) {
      phase = "edit";
      error = e instanceof Error && e.message === "429" ? t.limited : t.failed;
    }
  }
</script>

<Dialog bind:open>
  <DialogContent
    closeLabel={t.close}
    preventScroll={false}
    preventOverflowTextSelection={false}
    class={cn(studioType, phase === "sent" && "overflow-hidden pt-0")}
    closeButtonClassName={phase === "sent"
      ? "bg-background/90 text-foreground shadow-edge hover:bg-background"
      : undefined}
  >
    {#if phase === "sent"}
      <!-- As the mock: Dex across the top, edge to edge, then the title, the text and the buttons. -->
      <img
        src="/feedback/dex.jpg"
        alt={t.dexAlt}
        class="-mx-6 aspect-[12/5] w-[calc(100%+3rem)] max-w-none object-cover"
        data-feedback-sent
      />
      <DialogHeader>
        <DialogTitle>{t.receivedTitle}</DialogTitle>
        <DialogDescription>{t.received}</DialogDescription>
      </DialogHeader>
      <div class="flex justify-end gap-2">
        {#if onSeeInChat}<Button
            variant="outline"
            onclick={() => {
              open = false;
              onSeeInChat?.();
            }}>{t.seeInChat}</Button
          >{/if}
        <Button onclick={() => (open = false)}>{t.close}</Button>
      </div>
    {:else}
      <DialogHeader>
        <DialogTitle>{t.title}</DialogTitle>
        <DialogDescription>{t.description}</DialogDescription>
      </DialogHeader>
      <form
        class="grid gap-4"
        onsubmit={send}
        onpaste={(event) => {
          const pasted = event.clipboardData?.files;
          if (pasted?.length) {
            event.preventDefault();
            void add(pasted);
          }
        }}
        data-feedback-form
      >
        <ToggleGroup
          type="single"
          variant="segmented"
          aria-label={t.kind}
          class="justify-self-start"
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
        <Textarea
          bind:value={text}
          {placeholder}
          rows={4}
          maxlength={FEEDBACK_TEXT_MAX}
          disabled={phase === "sending"}
          aria-label={t.title}
          class="min-h-24"
        />
        <div class="grid gap-3">
          <input
            bind:this={picker}
            type="file"
            accept="image/*,video/*"
            multiple
            class="hidden"
            data-feedback-file
            onchange={(event) => {
              void add(event.currentTarget.files);
              event.currentTarget.value = "";
            }}
          />
          {#if files.length}
            <!-- After the first file the button gives way to a "+" tile at the end of the row (Slack, Linear, Notion). -->
            <ul class="m-0 flex list-none flex-wrap gap-2 p-0">
              {#each files as file (file.key)}
                <li
                  class="relative flex size-16 items-center justify-center overflow-hidden rounded-lg bg-muted shadow-edge"
                  title={file.error || file.name}
                  data-feedback-attachment
                >
                  {#if file.preview}<img
                      src={file.preview}
                      alt={file.name}
                      class="size-full object-cover"
                    />{:else}<Icon
                      icon={file.video ? "video-recorder" : "image-01"}
                      class="size-5 text-muted-foreground"
                    />{/if}
                  {#if !file.id && !file.error}<span
                      class="absolute inset-0 flex items-center justify-center bg-background/60"
                      ><Spinner /></span
                    >{/if}
                  {#if file.error}<span
                      class="absolute inset-0 flex items-center justify-center bg-destructive/15"
                      ><Icon
                        icon="alert-circle"
                        class="size-5 text-destructive"
                      /></span
                    >{/if}
                  <IconButton
                    type="button"
                    size="icon-xs"
                    variant="secondary"
                    class="absolute top-1 right-1 size-5 rounded-full [&_svg]:size-3"
                    label={t.remove}
                    onclick={() => remove(file.key)}
                    ><Icon icon="x" /></IconButton
                  >
                </li>
              {/each}
              {#if files.length < FEEDBACK_FILES_MAX}
                <li>
                  <button
                    type="button"
                    class="flex size-16 cursor-pointer items-center justify-center rounded-lg border border-dashed border-muted-foreground/50 text-muted-foreground transition-colors hover:border-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50"
                    aria-label={t.attachMore}
                    title={t.attachMore}
                    disabled={phase === "sending"}
                    onclick={() => picker?.click()}
                    data-feedback-add
                    ><Icon icon="plus" class="size-5" /></button
                  >
                </li>
              {/if}
            </ul>
          {:else}
            <div class="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={phase === "sending"}
                onclick={() => picker?.click()}
                ><Icon icon="paperclip" />{t.attach}</Button
              >
              <span class="text-xs text-muted-foreground">{t.attachHint}</span>
            </div>
          {/if}
          <Label class="flex items-center gap-2 font-normal"
            ><Checkbox bind:checked={withSystem} />{t.includeSystem}
            <span class="text-muted-foreground">({system})</span></Label
          >
        </div>
        {#if error}<p class="m-0 text-xs text-destructive" role="alert">
            {error}
          </p>{/if}
        <div class="flex justify-end gap-2">
          <Button type="button" variant="outline" onclick={() => (open = false)}
            >{t.cancel}</Button
          >
          <Button
            type="submit"
            disabled={!text.trim() || phase === "sending" || uploading}
            >{phase === "sending" ? t.sending : t.send}</Button
          >
        </div>
      </form>
    {/if}
  </DialogContent>
</Dialog>
