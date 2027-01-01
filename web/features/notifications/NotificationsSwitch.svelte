<script lang="ts" module>
  const id = "settings-notifications",
    hintId = `${id}-hint`;
</script>

<script lang="ts">
  import type { PwaService } from "../pwa/service";
  import { pwaText, type PwaText } from "../pwa/copy";
  import { notificationAlerts } from "./device";
  import NotificationsStatus from "./NotificationsStatus.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  /** Push to this device: the switch, or why it cannot turn on here and what to do. */
  let {
    owner,
    lang,
    row,
    hint,
  }: {
    owner: PwaService;
    lang: string;
    /** The settings card's row and hint classes. */
    row: string;
    hint: string;
  } = $props();
  const view = $derived(owner.state),
    push = $derived(owner.push);
  const alerts = $derived(notificationAlerts($view, $push.status));
  const text = (key: PwaText) => pwaText(lang, key);
  const retry = () => owner.retry();
  const turn = (on: boolean) => void owner.setNotifications(on);
</script>

<div data-notifications class={row}>
  <div class="flex min-w-0 flex-1 basis-0 flex-col gap-0.5">
    <label
      for={id}
      class={alerts.availability === "ready" ? "cursor-pointer" : ""}
      >{text("notifications")}</label
    >
    {#if alerts.availability === "denied"}<p id={hintId} class={hint}>
        {text("denied")}
      </p>
      <details class="text-xs leading-4 text-muted-foreground">
        <summary
          class="cursor-pointer rounded-control text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >{text("howAllow")}</summary
        >
        <p class="m-0 mt-1">{text("allowSteps")}</p>
      </details>{:else if alerts.availability === "ios"}<p
        id={hintId}
        class={hint}
      >
        {text("iosHint")}
      </p>
      <details class="text-xs leading-4 text-muted-foreground">
        <summary
          class="cursor-pointer rounded-control text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >{text("how")}</summary
        >
        <p class="m-0 mt-1">{text("ios")}</p>
      </details>{:else if alerts.availability === "unsupported"}<p
        id={hintId}
        class={hint}
      >
        {text("unsupported")}
      </p>{:else}<p id={hintId} class={hint}>
        {text("notificationsHint")}
      </p>{/if}
    <NotificationsStatus {alerts} {hint} {text} {retry} />
  </div>
  <Switch
    {id}
    aria-describedby={hintId}
    bind:checked={() => alerts.on || alerts.enabling, turn}
    disabled={alerts.availability !== "ready" || alerts.enabling}
  />
</div>
