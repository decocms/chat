<script lang="ts">
  import Switch from "../../../lib/studio/Switch.svelte";
  import {
    browserPrefs,
    opensInDesktop,
    setOpensInDesktop,
  } from "../../download/desktopLink";
  import { HINT, ROW } from "./look";
  import { say, type SettingsLanguage } from "./say";
  /** Room links in the desktop app (download/desktopLink.ts): per browser, where the app exists. */
  let { lang }: { lang: SettingsLanguage } = $props();
  let inDesktop = $state(opensInDesktop(browserPrefs()));
  const control = $props.id();
  function choose(wanted: boolean) {
    inDesktop = wanted;
    setOpensInDesktop(browserPrefs(), wanted);
  }
</script>

<label for={control} class="{ROW} cursor-pointer">
  <!-- flex-1: the longer line wraps, the switch stays at the right. -->
  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
    <span id="settings-desktop-links"
      >{say(
        lang,
        "Abrir links de salas no app desktop",
        "Open room links in the desktop app",
      )}</span
    >
    <p class={HINT}>
      {say(
        lang,
        "Um link de sala aberto neste navegador vai para o app do deco.chat. Desligue para voltar a abrir aqui.",
        "A room link opened in this browser goes to the deco.chat app. Turn it off to open them here again.",
      )}
    </p>
  </div>
  <Switch
    id={control}
    aria-labelledby="settings-desktop-links"
    bind:checked={() => inDesktop, choose}
  />
</label>
