<script lang="ts">
  import Chip from "../../lib/studio/Chip.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import {
    emptyFolder,
    folderSuggestions,
    runnerPath,
    type FolderError,
    type RunnerWhere,
  } from "./runner";
  import {
    FOLDER_ERROR_TEXT,
    roomAgentText,
    type RoomAgentCopyKey,
  } from "./roomCopy";
  /**
   * The repo folder of the room's agent on this computer (the runner's GET /where): the path field, the runner's
   * suggestions as chips (a chip fills the field, it does not save) and the runner's refusal. The agent dialog
   * (AgentAddWizard) shows it in step 2 of "Adicionar agent" and when you edit your agent on this computer.
   */
  let {
    value = $bindable(""),
    where,
    lang = "pt",
    disabled = false,
    error = null,
    warn = false,
    onedit,
  }: {
    value?: string;
    where: RunnerWhere | null;
    lang?: "pt" | "en";
    disabled?: boolean;
    error?: FolderError | null;
    /** Show the empty-folder warning (no repo for the agent to read). */
    warn?: boolean;
    /** The value changed (typed, or a chip): the parent clears its error. */
    onedit?: () => void;
  } = $props();
  const text = (key: RoomAgentCopyKey) => roomAgentText(lang, key);
  const suggestions = $derived(folderSuggestions(where));
  let field = $state<HTMLInputElement | null>(null);
</script>

<div data-folder-field class="grid min-w-0 gap-1.5">
  {#if warn && emptyFolder(where)}<p
      data-folder-warning
      class="m-0 flex items-start gap-1.5 text-xs text-foreground"
    >
      <Icon
        icon="alert-triangle"
        class="mt-px size-3.5 shrink-0 text-warning"
      />{text("folderEmpty")}
    </p>{/if}
  <div class="flex min-w-0 items-center gap-1.5">
    <Input
      size="sm"
      bind:value
      bind:ref={field}
      placeholder={text("folderPaste")}
      aria-label={text("folderPaste")}
      aria-invalid={error ? true : undefined}
      autocomplete="off"
      autocapitalize="off"
      spellcheck={false}
      {disabled}
      class="min-w-0 flex-1 font-mono text-xs"
      oninput={() => onedit?.()}
    />
  </div>
  {#if suggestions.length}<div
      class="flex min-w-0 flex-wrap gap-1"
      role="group"
      aria-label={text("folderSuggestions")}
    >
      {#each suggestions as folder (folder)}<Chip class="max-w-full min-w-0"
          >{#snippet child({ props })}<button
              type="button"
              {...props}
              data-folder-suggestion
              title={folder}
              {disabled}
              onclick={() => {
                value = runnerPath(where, folder);
                onedit?.();
                field?.focus();
              }}
              ><Icon icon="folder" size={12} class="shrink-0" /><span
                class="truncate">{runnerPath(where, folder)}</span
              ></button
            >{/snippet}</Chip
        >{/each}
    </div>{/if}
  {#if error}<p
      data-folder-error
      role="alert"
      class="m-0 text-xs text-destructive-text"
    >
      {text(FOLDER_ERROR_TEXT[error])}
    </p>{/if}
</div>
