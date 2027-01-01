<script lang="ts">
  import type { PwaText } from "../pwa/copy";
  import type { NotificationAlerts } from "./device";
  import Button from "../../lib/studio/Button.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  /** How turning notifications on went: it works on it, it failed (with "try again"), or the server cannot send. */
  let {
    alerts,
    hint,
    text,
    retry,
  }: {
    alerts: NotificationAlerts;
    hint: string;
    text: (key: PwaText) => string;
    retry: () => void;
  } = $props();
  const tryAgain = (event: { currentTarget: EventTarget & Element }) => {
    if (event.currentTarget.isConnected) retry();
  };
</script>

{#if alerts.enabling}<p
    role="status"
    class="m-0 flex items-center gap-1.5 text-xs leading-4 text-muted-foreground"
  >
    <Spinner size="xs" />{text("enabling")}
  </p>{:else if alerts.failed}<div
    role="alert"
    class="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1 text-xs leading-4 text-destructive-text"
  >
    <span>{text("enableFailed")}</span><Button
      variant="outline"
      size="sm"
      onclick={tryAgain}>{text("tryAgain")}</Button
    >
  </div>{:else if alerts.unavailable}<p role="status" class={hint}>
    {text("unavailable")}
  </p>{/if}
