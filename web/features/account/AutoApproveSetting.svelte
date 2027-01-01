<script lang="ts">
  import { client } from "../../lib/client/api";
  import { AutoApproveResult } from "../../../shared/schemas";
  import { untrack } from "svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import { say } from "./page/say";
  import { settingsText } from "./settings";

  /**
   * Settings → Account: "Aprovar tudo" (Gimenes, Dec 2026), on by default (only an explicit off here
   * stores 0; src/privateAsk.ts autoApproveOn). On, the server approves every
   * permission question of all your agents (src/agent.ts permission_wait). It is turned on and off only here: the
   * user center's card no longer has it (PO, Dec 2026: it approved blindly).
   */
  let {
    on: initial,
    lang,
    save = async (wanted: boolean) => {
      const r = await client("/").api.me["auto-approve"].$post({
        json: { on: wanted },
      });
      const v = AutoApproveResult.safeParse(await r.json());
      return r.ok && v.success ? v.data.on : null;
    },
  }: {
    on: boolean;
    lang: "pt" | "en";
    /** Saves the choice; the saved value, or null when it failed (the switch goes back). */
    save?: (on: boolean) => Promise<boolean | null>;
  } = $props();
  let on = $state(untrack(() => initial)),
    busy = $state(false),
    failed = $state(false);
  async function set(wanted: boolean) {
    const before = on;
    on = wanted;
    busy = true;
    failed = false;
    try {
      const saved = await save(wanted);
      if (saved === null) {
        on = before;
        failed = true;
      } else on = saved;
    } catch {
      on = before;
      failed = true;
    } finally {
      busy = false;
    }
  }
  const choose = (wanted: boolean) => void set(wanted);
</script>

<!-- Not a <label>: a label around the switch button turns one click into two (on, then off again; #3638). -->
<div
  data-auto-approve-setting
  class="flex min-h-14 items-center justify-between gap-4 px-4 py-3"
>
  <span class="flex min-w-0 flex-col gap-0.5">
    <span id="settings-auto-approve"
      >{say(lang, "Aprovar tudo", "Approve all")}</span
    >
    <span class="text-xs leading-4 text-muted-foreground"
      >{say(
        lang,
        "Os pedidos de permissão dos seus agents são aprovados sozinhos, sem perguntar.",
        "Your agents' permission requests are approved on their own, with no question.",
      )}</span
    >
    {#if failed}<span role="alert" class="text-xs text-destructive-text"
        >{settingsText(lang, "saveFailed")}</span
      >{/if}
  </span>
  <Switch
    checked={on}
    disabled={busy}
    onCheckedChange={choose}
    aria-labelledby="settings-auto-approve"
  />
</div>
