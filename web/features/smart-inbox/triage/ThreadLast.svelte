<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import type { Translate } from "../../../lib/translate";
  /** The thread's last line from the summary: its messages did not come. */
  let {
    last,
    age,
    t,
  }: {
    last: { who: string; text: string } | null;
    age: string;
    t: Translate;
  } = $props();
  const person = (name: string) => ({ kind: "person", name }) as const;
</script>

{#if last}<div data-triage-thread class="flex items-start gap-2.5">
    <Avatar subject={person(last.who)} size="sm" class="size-7" />
    <div class="min-w-0 flex-1">
      <div class="flex gap-2 text-xs leading-5 text-muted-foreground">
        <b class="font-medium text-foreground">{last.who}</b>{age}
      </div>
      <p class="m-0 break-words">{last.text}</p>
    </div>
  </div>{:else}<p class="m-0 text-xs text-muted-foreground">
    {t("Abra a thread para ver as mensagens.")}
  </p>{/if}
