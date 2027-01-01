<script lang="ts">
  import AnswerStatus from "./AnswerStatus.svelte";
  import { createPermission } from "./choices/permission.svelte";
  import PermissionButtons from "./choices/PermissionButtons.svelte";
  import { quietPill } from "./pill";
  import type { ChoicesProps } from "./choices/types";
  import {
    closedText,
    permissionAnswerText,
    waitingForText,
  } from "./choices/words";

  /** Your Claude asks to do something: Aprovar or Negar, the answer, or whose permission it is. */
  const props: ChoicesProps = $props();
  const permission = createPermission(() => props);
  const vb = $derived(props.vb);
  const approved = (text: string) => /^\s*aprov/i.test(text);
</script>

<div data-permission class="space-y-2 font-sans text-sm text-foreground">
  {#if permission.answer}<p
      role="status"
      class="m-0 rounded-control border border-border bg-muted p-3"
    >
      {permissionAnswerText(
        approved(permission.answer.text),
        vb.name(permission.answer.author),
        vb.t,
      )} · {vb.hhmm(permission.answer.ts)}
    </p>
  {:else if props.choices.closed}<p class="m-0 text-muted-foreground">
      {closedText(props.choices, vb.t)}
    </p>
  {:else if permission.actionable}<PermissionButtons {permission} t={vb.t} />
  {:else}<div class="flex flex-wrap gap-2">
      {#each props.choices.options as option, index (index)}<span
          class={quietPill(false)}>{option}</span
        >{/each}
    </div>
    <small class="text-muted-foreground"
      >{waitingForText(vb.name(props.message.author), vb.t)}</small
    >{/if}
  {#if permission.ruleFailed}<p
      role="alert"
      class="m-0 text-xs text-destructive-text"
    >
      {vb.t("Não deu para criar a regra.")}
    </p>{/if}
  <AnswerStatus
    status={permission.status}
    t={vb.t}
    onretry={permission.retry}
  />
</div>
