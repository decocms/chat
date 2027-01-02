<script lang="ts" module>
  import type { FeedbackKind } from "./api";
  import type { FeedbackCopy } from "./copy";

  const KINDS: FeedbackKind[] = ["problem", "idea", "praise"];
  const PLACEHOLDERS = {
    problem: "placeholderProblem",
    idea: "placeholderIdea",
    praise: "placeholderPraise",
  } as const satisfies Record<FeedbackKind, keyof FeedbackCopy>;
</script>

<script lang="ts">
  import { FEEDBACK_TEXT_MAX } from "../../../shared/schemas";
  import Button from "../../lib/studio/Button.svelte";
  import Checkbox from "../../lib/studio/Checkbox.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import ToggleGroup from "../../lib/studio/ToggleGroup.svelte";
  import ToggleGroupItem from "../../lib/studio/ToggleGroupItem.svelte";
  import FeedbackFiles from "./FeedbackFiles.svelte";
  import type { FeedbackReport } from "./report.svelte";

  /** What the person writes. A paste or a drop on the form attaches files. */
  let {
    report,
    oncancel,
    t,
  }: { report: FeedbackReport; oncancel: () => void; t: FeedbackCopy } =
    $props();
  const sending = () => report.phase === "sending";
  const kindOf = () => report.kind;
  function send(event: SubmitEvent) {
    event.preventDefault();
    void report.send();
  }
  function paste(event: ClipboardEvent) {
    const pasted = event.clipboardData?.files;
    if (!pasted?.length) return;
    event.preventDefault();
    report.attach(pasted);
  }
  function allowFiles(event: DragEvent) {
    if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
  }
  function drop(event: DragEvent) {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    report.attach(event.dataTransfer.files);
  }
</script>

<form
  class="grid gap-4"
  onsubmit={send}
  onpaste={paste}
  ondragover={allowFiles}
  ondrop={drop}
  data-feedback-form
>
  <ToggleGroup
    type="single"
    variant="segmented"
    aria-label={t.kind}
    class="justify-self-start"
    bind:value={kindOf, report.chooseKind}
    >{#each KINDS as option (option)}<ToggleGroupItem value={option}
        >{t[option]}</ToggleGroupItem
      >{/each}</ToggleGroup
  >
  <Textarea
    bind:value={report.text}
    placeholder={t[PLACEHOLDERS[report.kind]]}
    rows={4}
    maxlength={FEEDBACK_TEXT_MAX}
    disabled={sending()}
    aria-label={t.title}
    class="min-h-24"
  />
  <div class="grid gap-3">
    <FeedbackFiles
      files={report.files}
      disabled={sending()}
      onattach={report.attach}
      ondetach={report.detach}
      {t}
    />
    <Label class="flex items-center gap-2 font-normal"
      ><Checkbox bind:checked={report.withSystem} />{t.includeSystem}
      <span class="text-muted-foreground">({report.system})</span></Label
    >
  </div>
  {#if report.error}<p class="m-0 text-xs text-destructive" role="alert">
      {report.error}
    </p>{/if}
  <div class="flex justify-end gap-2">
    <Button type="button" variant="outline" onclick={oncancel}
      >{t.cancel}</Button
    >
    <Button type="submit" disabled={!report.ready}
      >{sending() ? t.sending : t.send}</Button
    >
  </div>
</form>
