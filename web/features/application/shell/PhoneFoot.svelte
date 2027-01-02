<script lang="ts">
  import { settingsHref } from "../../account/settings";
  import PhoneTabs from "../../home/PhoneTabs.svelte";
  import NewButton from "../../home/phone/NewButton.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { PILL_ACTION, PILL_ROUND } from "../../phone-bar/look";
  import type { Shell } from "./shell.svelte";
  const props: { shell: Shell } = $props();
  const shell = $derived(props.shell);
  const openProfile = () => shell.go(settingsHref());
</script>

<!-- The bar draws while your account loads too (its counts and your face land later), so the home's loading state and the
  smart Inbox's have the real bar, not a copy (Gimenes, df22340d msg 3437). -->
{#snippet newInBar()}{#if shell.account.me}<NewButton
      home={shell.home}
      me={shell.account.me}
    />{:else}<span aria-hidden="true" class={[PILL_ACTION, "flex items-center"]}
      ><span class={PILL_ROUND}><Icon icon="plus" class="size-5" /></span></span
    >{/if}{/snippet}
{#if shell.phoneNav.shown && !shell.phoneWelcome}<PhoneTabs
    pill={shell.home.pill}
    current={shell.phoneNav.selected}
    facts={shell.account.me ? shell.services.personal.facts.current : undefined}
    t={shell.services.t}
    onpick={shell.phoneNav.pick}
    me={shell.account.me ?? undefined}
    onprofile={openProfile}
    action={shell.home.pill ? newInBar : undefined}
  />{/if}
