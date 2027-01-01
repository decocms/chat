<script lang="ts">
  import {
    FIELD_LIMIT,
    type PermissionInput,
  } from "../chat-interactive/permissionInput";

  /**
   * What your Claude's permission will do (AskCard), read from its input (permissionInput.ts): a command or one
   * value as code, an object as "key: value" rows. A long value shows cut; a click shows all of it, and its tooltip
   * has it too. Long words wrap, so nothing scrolls sideways. An empty input draws nothing.
   */
  let { input }: { input: PermissionInput } = $props();
  let open = $state<Record<string, boolean>>({});
  const cut = (value: string) =>
    value.length > FIELD_LIMIT ? `${value.slice(0, FIELD_LIMIT - 1)}…` : value;
  const toggle = (key: string) => () => {
    open[key] = !open[key];
  };
</script>

{#if input.kind === "code"}<pre
    data-ask-input="code"
    class="m-0 min-w-0 font-mono text-xs leading-5 break-all whitespace-pre-wrap">{input.text}</pre>{:else if input.kind === "fields"}<dl
    data-ask-input="fields"
    class="m-0 grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs leading-5"
  >
    {#each input.fields as field, index (index)}<dt
        class="font-mono text-muted-foreground"
      >
        {field.key}
      </dt>
      <dd class="m-0 min-w-0 font-mono break-all">
        {#if field.value.length > FIELD_LIMIT}<button
            type="button"
            data-ask-field-toggle
            aria-expanded={!!open[field.key]}
            title={field.value}
            class="m-0 w-full cursor-pointer border-0 bg-transparent p-0 text-left font-mono text-xs leading-5 break-all whitespace-pre-wrap text-foreground"
            onclick={toggle(field.key)}
            >{open[field.key] ? field.value : cut(field.value)}</button
          >{:else}{field.value}{/if}
      </dd>{/each}
  </dl>{/if}
