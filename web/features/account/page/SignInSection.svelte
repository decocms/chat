<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Heading from "../../../lib/ui/Heading.svelte";
  import type { LoginsResult } from "../../../../shared/schemas";
  import { settingsText } from "../settings";
  import { loginRows } from "./logins";
  import { CARD, ROW, SECTION } from "./look";
  import { say, type SettingsLanguage } from "./say";
  /** How you sign in, and when you last did with each. */
  let {
    logins,
    loading,
    failed,
    lang,
    onretry,
  }: {
    logins: LoginsResult | null;
    loading: boolean;
    failed: boolean;
    lang: SettingsLanguage;
    onretry: () => void;
  } = $props();
</script>

<section class={SECTION} aria-labelledby="settings-signin">
  <div class="flex flex-col gap-0.5 px-1">
    <Heading
      level={3}
      id="settings-signin"
      class="m-0 font-sans text-[0.9375rem] font-semibold"
      >{say(lang, "Como você entra", "How you sign in")}</Heading
    >
  </div>
  <div class={CARD}>
    {#if loading}<p role="status" class="m-0 px-4 py-3 text-muted-foreground">
        {say(lang, "Carregando…", "Loading…")}
      </p>{:else if failed}<div class={ROW}>
        <p role="alert" class="m-0">
          {settingsText(lang, "loadFailed")}
        </p>
        <Button variant="outline" size="sm" onclick={onretry}
          >{settingsText(lang, "retry")}</Button
        >
      </div>{:else if logins}<ul
        class="m-0 list-none divide-y divide-border p-0"
      >
        {#each loginRows(logins, lang) as row (row.method)}<li class={ROW}>
            <span>{row.label}</span><span class="text-xs text-muted-foreground"
              >{row.note}</span
            >
          </li>{/each}
      </ul>{/if}
  </div>
</section>
