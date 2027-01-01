<script lang="ts">
  import type { MeResult, NotificationLevel } from "../../../../shared/schemas";
  import Button from "../../../lib/studio/Button.svelte";
  import AutoApproveSetting from "../AutoApproveSetting.svelte";
  import NotificationLevelSetting from "../NotificationLevelSetting.svelte";
  import type { AccountBinding, AccountSession } from "../session";
  import { CARD, ROW, SECTION } from "./look";
  import { say, type SettingsLanguage } from "./say";
  import SectionTitle from "./SectionTitle.svelte";
  import SignOutRows from "./SignOutRows.svelte";
  /** What holds on every device: approvals, the level of notifications, archived rooms and signing out. */
  let {
    owner,
    binding,
    me,
    lang,
    onArchive,
    onLogout,
  }: {
    owner: AccountSession;
    binding: AccountBinding;
    me: MeResult;
    lang: SettingsLanguage;
    onArchive: () => void;
    onLogout: (all: boolean) => void;
  } = $props();
  const view = $derived(owner.state.current);
  const title = $derived(say(lang, "Conta", "Account"));
  const setLevel = (level: NotificationLevel) =>
    owner.setNotificationLevel(binding, level);
  const owns = () => owner.owns(binding);
  function openArchive() {
    if (owns()) onArchive();
  }
</script>

<section class={SECTION} aria-label={title}>
  <SectionTitle {title} />
  <div class={CARD}>
    {#key me.email}<AutoApproveSetting
        on={me.auto_approve !== false}
        {lang}
      />{/key}
    <NotificationLevelSetting
      value={view.notificationLevelPending ??
        me.notification_level ??
        "mentions"}
      legacyStale={me.notification_level === undefined &&
        me.vibe_stale_alerts === true}
      busy={!!view.notificationLevelPending}
      failed={view.notificationLevelError ?? false}
      {lang}
      onchange={setLevel}
    />
    <div class={ROW}>
      <span>{say(lang, "Salas arquivadas", "Archived rooms")}</span>
      <Button variant="outline" size="sm" onclick={openArchive}
        >{say(lang, "Abrir", "Open")}</Button
      >
    </div>
    <SignOutRows {lang} {owns} {onLogout} />
  </div>
</section>
