<script lang="ts">
  import { settingsHref } from "../../account/settings";
  import PhoneHomeFoot from "../../home/phone/PhoneHomeFoot.svelte";
  import PhoneTabs from "../../home/PhoneTabs.svelte";
  import type { Shell } from "./shell.svelte";
  const props: { shell: Shell } = $props();
  const shell = $derived(props.shell);
  const openProfile = () => shell.go(settingsHref());
</script>

<!-- The bar draws while your account loads too (its counts and your face land later), so the home's loading state and the
  smart Inbox's have the real bar, not a copy (Gimenes, df22340d msg 3437). -->
{#if shell.phoneNav.shown && !shell.phoneWelcome}{#if shell.home.pill}<PhoneHomeFoot
      home={shell.home}
      me={shell.account.me ?? undefined}
      t={shell.services.t}
      current={shell.phoneNav.selected}
      onpick={shell.phoneNav.pick}
      onsettings={openProfile}
    />{:else}<PhoneTabs
      current={shell.phoneNav.selected}
      facts={shell.account.me
        ? shell.services.personal.facts.current
        : undefined}
      t={shell.services.t}
      onpick={shell.phoneNav.pick}
      me={shell.account.me ?? undefined}
      onprofile={openProfile}
    />{/if}{/if}
