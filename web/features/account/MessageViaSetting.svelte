<script lang="ts">
  import { client } from "../../lib/client/api";
  import { MessageViaResult } from "../../../shared/schemas";
  import { createApplicationCopy } from "../application/copy";
  import { untrack } from "svelte";
  import Switch from "../../lib/studio/Switch.svelte";

  /**
   * Settings → Account: show where I send my messages from, off by default. On, your new messages (and your agents')
   * keep the app they were sent from, shown as "· via Decochat for iOS" next to their time (shared/sentVia.ts). The
   * server stores it (src/book.ts sentViaFor); this only saves it. Same row as AutoApproveSetting.
   */
  let {
    on: initial,
    lang,
    save = async (wanted: boolean) => {
      const r = await client("/").api.me["message-via"].$post({
        json: { on: wanted },
      });
      const v = MessageViaResult.safeParse(await r.json());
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
  const t = $derived(createApplicationCopy(lang));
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
</script>

<!-- Not a <label>: a label around the switch button turns one click into two (on, then off again; #3638). -->
<div
  data-message-via-setting
  class="flex min-h-14 items-center justify-between gap-4 px-4 py-3"
>
  <span class="flex min-w-0 flex-col gap-0.5">
    <span id="settings-message-via"
      >{t("Mostrar de onde envio minhas mensagens")}</span
    >
    <span class="text-xs leading-4 text-muted-foreground"
      >{t(
        "Suas mensagens novas mostram o app, como “via Decochat for iOS”.",
      )}</span
    >
    {#if failed}<span role="alert" class="text-xs text-destructive"
        >{t("Não deu para salvar. Tente de novo.")}</span
      >{/if}
  </span>
  <Switch
    checked={on}
    disabled={busy}
    onCheckedChange={(v) => void set(v)}
    aria-labelledby="settings-message-via"
  />
</div>
