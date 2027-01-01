<script lang="ts">
  import DeviceAlerts from "../../notifications/DeviceAlerts.svelte";
  import { hasDesktopApp } from "../../download/desktopLink";
  import type { PwaService } from "../../pwa/service";
  import type { DeviceLock } from "../device";
  import DesktopLinksRow from "./DesktopLinksRow.svelte";
  import LanguageRow from "./LanguageRow.svelte";
  import LockRow from "./LockRow.svelte";
  import { HINT, ROW } from "./look";
  import type { SettingsLanguage } from "./say";
  import ThemeRow, { type Theme } from "./ThemeRow.svelte";
  /** "Este aparelho": alerts, theme, language, the lock, and links in the desktop app. */
  let {
    pwa,
    device,
    account,
    owns,
    lang,
    theme,
    onTheme,
    onLanguage,
  }: {
    pwa: PwaService;
    device: DeviceLock;
    account: string;
    /** The page is still this account's. */
    owns: () => boolean;
    lang: SettingsLanguage;
    theme: Theme;
    onTheme: (theme: Theme) => void;
    onLanguage: (lang: SettingsLanguage) => void;
  } = $props();
  const desktopApp = hasDesktopApp(
    navigator.userAgent,
    navigator.maxTouchPoints,
  );
</script>

<DeviceAlerts owner={pwa} {lang} row={ROW} hint={HINT} />
<ThemeRow {theme} {lang} {onTheme} />
<LanguageRow {lang} {onLanguage} />
<LockRow {device} {account} {owns} {lang} />
{#if desktopApp}<DesktopLinksRow {lang} />{/if}
