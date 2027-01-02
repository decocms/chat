<script lang="ts">
  import { untrack } from "svelte";
  import DeviceLockScreen from "../../account/DeviceLockScreen.svelte";
  import IncomingCall from "../../call/IncomingCall.svelte";
  import ComposerSlot from "../../composer/ComposerSlot.svelte";
  import Onboarding from "../../onboarding/Onboarding.svelte";
  import { tour } from "../../onboarding/tour";
  import Tour from "../../onboarding/Tour.svelte";
  import { FOOT_OVER_PILL, FOOT_OVER_TABS } from "./look";
  import type { Shell } from "./shell.svelte";
  import WriteDialogs from "./WriteDialogs.svelte";
  const props: { shell: Shell } = $props();
  const shell = untrack(() => props.shell),
    { services } = shell,
    room = services.rootRoom.state;
  const navigate = (path: string) => services.actions.navigate(path);
  const chime = () => services.pwa.alert();
  const overPill = $derived(
    shell.home.pill && (shell.place.kind === "room" || shell.phoneNav.shown),
  );
</script>

<IncomingCall
  current={room.current.roomId ?? null}
  {navigate}
  {chime}
  t={services.t}
/>
<DeviceLockScreen owner={services.device} lang={services.language} />
<!-- The first run is a dialog over the Home (Valls), then its tour (and "Ver o tour" in the guide's menu): over the page,
  wherever you are. -->
{#if !shell.place.denied && !shell.welcomeOffer.on}<Onboarding
    owner={shell.onboarding}
    lang={shell.lang}
  />{/if}
{#if shell.account.me}<Tour {tour} lang={shell.lang} /><WriteDialogs
    {shell}
    me={shell.account.me}
  />{/if}
<!-- No composer on screen (the home, a phone's sheet, a room you only read): the slot at the foot, over the foot bar. What
  stands in the composer's place with a button of its own ("Ligue seu agent", "Restaurar") has its own slot. -->
<ComposerSlot
  t={services.t}
  place="foot"
  class={overPill ? FOOT_OVER_PILL : FOOT_OVER_TABS}
/>
