<script lang="ts">
  import { untrack } from "svelte";
  import Switch from "../../../lib/studio/Switch.svelte";
  import type { DeviceLock } from "../device";
  import { settingsText } from "../settings";
  import { HINT, ROW } from "./look";
  import { say, type SettingsLanguage } from "./say";
  /** Face ID when the app opens: a lock of this device, not of the account. */
  let {
    device,
    account,
    owns,
    lang,
  }: {
    device: DeviceLock;
    account: string;
    /** The page is still this account's. */
    owns: () => boolean;
    lang: SettingsLanguage;
  } = $props();
  const store = untrack(() => device.state);
  const lock = $derived($store);
  const control = $props.id();
  function configure(wanted: boolean) {
    if (owns()) void device.configure(wanted, account, owns);
  }
</script>

<label for={control} class="{ROW} cursor-pointer">
  <div class="flex min-w-0 flex-col gap-0.5">
    <span id="settings-lock"
      >{say(
        lang,
        "Exigir Face ID ao abrir",
        "Require Face ID when opening",
      )}</span
    >
    {#if !lock.supported}<p class={HINT}>
        {settingsText(lang, "unavailable")}
      </p>{/if}
    {#if lock.error}<p role="alert" class="m-0 text-xs text-destructive-text">
        {settingsText(lang, "lockFailed")}
      </p>{/if}
  </div>
  <Switch
    id={control}
    aria-labelledby="settings-lock"
    bind:checked={() => lock.enabled, configure}
    disabled={!lock.supported || lock.busy}
  />
</label>
