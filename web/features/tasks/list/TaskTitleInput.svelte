<script lang="ts">
  import { untrack } from "svelte";
  import type { Task } from "../../../app/panels";
  import Input from "../../../lib/studio/Input.svelte";
  import type { Translate } from "../../../lib/translate";
  /** The title as a field, with all of it selected. Enter or leaving the field saves it, Escape does not. */
  let {
    task,
    t,
    onsave,
    oncancel,
  }: {
    task: Task;
    t: Translate;
    onsave: (task: Task, title: string) => void;
    oncancel: () => void;
  } = $props();
  let title = $state.raw(untrack(() => task.title)),
    input = $state.raw<HTMLInputElement | null>(null);
  $effect(() => {
    input?.focus();
    input?.select();
  });
  const save = () => onsave(task, title);
  function saveOrCancel(event: KeyboardEvent) {
    if (event.key === "Enter") {
      event.preventDefault();
      save();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      oncancel();
    }
  }
</script>

<Input
  data-task-edit={task.id}
  aria-label={t("Clique para editar")}
  class="min-w-32 flex-1"
  bind:ref={input}
  bind:value={title}
  onblur={save}
  onkeydown={saveOrCancel}
/>
