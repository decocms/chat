<script lang="ts">
  import type { PwaService } from "../pwa/service";
  import NotificationsSwitch from "./NotificationsSwitch.svelte";
  import SoundSwitch from "./SoundSwitch.svelte";
  /**
   * The two alert rows of "This device" on /settings, in the card style of the
   * other rows: Notifications (push to this device, off until the person turns it on; a device that never chose gets one offer, see NotifyOffer) and Sound
   * (the in-app chime, on by default). Each switch is independent.
   */
  const props: {
    owner: PwaService;
    lang: string;
    /** The settings card's row and hint classes. */
    row: string;
    hint: string;
  } = $props();
</script>

<NotificationsSwitch {...props} />
<SoundSwitch {...props} />
