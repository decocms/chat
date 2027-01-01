<script lang="ts">
  import Input from "../../../lib/studio/Input.svelte";
  import AgentFolderField from "../AgentFolderField.svelte";
  import { PROFILE_ERROR_TEXT } from "../roomCopy";
  import type { HereSettings } from "./here.svelte";
  import { FIELD_LABEL, type DialogText } from "./shape";
  /** The room's repo folder on this computer: the field, the chips, the runner's refusal. Under it, the Claude Code
   *  profile of an agent that the runner opens. */
  let {
    here,
    busy,
    lang,
    text,
  }: {
    here: HereSettings;
    busy: boolean;
    lang: "pt" | "en";
    text: DialogText;
  } = $props();
  const typed = (event: Event & { currentTarget: HTMLInputElement }) =>
    here.typeProfile(event.currentTarget.value);
</script>

<div data-agent-add-folder class="grid gap-1.5">
  <span class={FIELD_LABEL}>{text("folderLabel")}</span><AgentFolderField
    bind:value={here.folder}
    where={here.where}
    {lang}
    error={here.folderError}
    warn={here.folderIsSaved}
    disabled={busy}
    onedit={here.folderEdited}
  />{#if !here.folderError}<span
      data-folder-hint={here.byHand ? "hand" : "runner"}
      class="px-0.5 text-xs text-muted-foreground"
      >{text(here.byHand ? "folderHand" : "folderHint")}</span
    >{/if}
</div>
{#if here.profiles}<label data-agent-profile class="grid gap-1.5">
    <span class={FIELD_LABEL}>{text("profileLabel")}</span><Input
      size="sm"
      value={here.profile}
      placeholder="~/.claude"
      aria-invalid={here.profileError ? true : undefined}
      autocomplete="off"
      autocapitalize="off"
      spellcheck={false}
      disabled={busy}
      class="font-mono text-xs"
      oninput={typed}
    />{#if here.profileError}<span
        role="alert"
        class="px-0.5 text-xs text-destructive-text"
        >{text(PROFILE_ERROR_TEXT[here.profileError])}</span
      >{:else}<span class="px-0.5 text-xs text-muted-foreground"
        >{text("profileHint")}</span
      >{/if}
  </label>{/if}
