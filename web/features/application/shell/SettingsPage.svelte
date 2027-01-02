<script lang="ts">
  import { untrack } from "svelte";
  import DeferredRouteStatus from "../../deferred-view/DeferredRouteStatus.svelte";
  import type { Shell } from "./shell.svelte";
  const props: { shell: Shell } = $props();
  const shell = untrack(() => props.shell),
    { services } = shell,
    page = shell.pages.settings.state,
    words = { t: services.t, ago: shell.ago };
  const Settings = $derived(page.current.component);
  const retry = () => void shell.pages.settings.retry();
  function openArchive() {
    if (shell.current()) services.actions.archived();
  }
  function logout(all: boolean) {
    if (shell.current() && services.account.current())
      void services.actions.logout(all);
  }
</script>

{#if Settings}<Settings
    owner={services.account}
    device={services.device}
    pwa={services.pwa}
    agents={services.agents}
    origin={shell.effects.origin}
    lang={services.language}
    vb={words}
    room={shell.place.settingsRoom}
    theme={shell.theme}
    onTheme={shell.chooseTheme}
    onLanguage={shell.chooseLanguage}
    onArchive={openArchive}
    onLogout={logout}
  />{:else}<DeferredRouteStatus
    phase={page.current.phase}
    lang={services.language}
    label={shell.lang === "en" ? "Settings" : "Configurações"}
    {retry}
    current={shell.current}
  />{/if}
