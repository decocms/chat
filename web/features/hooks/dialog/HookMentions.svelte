<script lang="ts" module>
  /** One of the room's people (never an agent). */
  export type Mentionable = { email: string; name: string };
</script>

<script lang="ts">
  import Label from "../../../lib/studio/Label.svelte";
  import { HOOK_MENTIONS_MAX } from "../api";
  import HookMention from "./HookMention.svelte";
  import type { Translate } from "../../../lib/translate";

  let {
    id,
    allowed,
    people,
    onchange,
    t,
  }: {
    id: string;
    allowed: readonly string[];
    people: Mentionable[];
    onchange: (email: string, on: boolean) => void;
    t: Translate;
  } = $props();
  const full = $derived(allowed.length >= HOOK_MENTIONS_MAX);
</script>

<div
  class="grid gap-1.5 font-sans text-sm"
  role="group"
  aria-labelledby={`hook-mentions-${id}`}
  data-hook-mentions={id}
>
  <Label id={`hook-mentions-${id}`}>{t("Quem o webhook pode mencionar")}</Label>
  {#if people.length}
    <ul
      class="m-0 grid max-h-40 list-none gap-2 overflow-y-auto rounded-control border border-border p-3"
    >
      {#each people as person (person.email)}<HookMention
          {person}
          on={allowed.includes(person.email)}
          {full}
          {onchange}
        />{/each}
    </ul>
  {/if}
  <p class="m-0 text-xs leading-4 text-muted-foreground">
    {t(
      "Até 10 pessoas da sala. O texto usa o @ da pessoa; no máximo 3 por mensagem. Agents nunca são mencionados. A menção só avisa se as notificações não estiverem em Silencioso.",
    )}
  </p>
</div>
