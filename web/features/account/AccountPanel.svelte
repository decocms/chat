<script lang="ts">
  import { untrack } from "svelte";
  import type { Snippet } from "svelte";
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import Heading from "../../lib/ui/Heading.svelte";
  import type { DeviceLock } from "./device";
  import AccountSection from "./page/AccountSection.svelte";
  import { CARD, SECTION } from "./page/look";
  import { createNameDraft } from "./page/nameDraft.svelte";
  import ProfileSection from "./page/ProfileSection.svelte";
  import type { SettingsLanguage } from "./page/say";
  import { followSectionLink } from "./page/sectionLink.svelte";
  import SectionTitle from "./page/SectionTitle.svelte";
  import SignInSection from "./page/SignInSection.svelte";
  import { settingsUsage } from "./page/usage";
  import type { AccountBinding, AccountSession } from "./session";
  import { settingsText } from "./settings";
  /**
   * The settings page (/settings): you (name, photo, how you sign in), the
   * agents you connected, cloud agents, this device, and signing out. Each
   * section is an anchor (`#profile`, `#agents`, `#cloud`, `#device`), the
   * sections the page's sidebar lists.
   */
  let {
    owner,
    device,
    lang,
    onArchive,
    onLogout,
    agentSettings,
    cloud,
    thisDevice,
  }: {
    owner: AccountSession;
    device: DeviceLock;
    lang: SettingsLanguage;
    onArchive: () => void;
    onLogout: (all: boolean) => void;
    agentSettings: Snippet<[string]>;
    cloud: Snippet<[string]>;
    /** The rows of "This device". */
    thisDevice: Snippet<[AccountBinding]>;
  } = $props();
  const view = untrack(() => owner.state);
  const stopLock = () => device.cancel();
  $effect(() => stopLock);
  followSectionLink(() => view.current.open && !!view.current.me);
  const draft = createNameDraft(() => view.current.me);
  const trackUsage = untrack(() =>
    settingsUsage(device.state, (binding) => owner.owns(binding)),
  );
  const readLogins = () => owner.logins();
</script>

{#snippet page(binding: AccountBinding)}
  {#if view.current.me}<div
      data-account
      use:trackUsage={binding}
      class="mx-auto w-full max-w-2xl flex flex-col gap-10 px-4 py-8 font-sans text-sm text-foreground md:px-8 md:py-12"
    >
      <Heading level={1} class="m-0 px-1 font-sans text-2xl"
        >{settingsText(lang, "title")}</Heading
      >
      <ProfileSection {owner} {binding} me={view.current.me} {draft} {lang} />
      <SignInSection
        logins={view.current.logins}
        loading={view.current.loginsLoading}
        failed={!!view.current.loginsError}
        {lang}
        onretry={readLogins}
      />
      <section id="agents" data-account-agents class={SECTION}>
        <SectionTitle title={settingsText(lang, "agents")} />
        {@render agentSettings(binding.account)}
      </section>
      <section id="cloud" class={SECTION}>
        <SectionTitle title={settingsText(lang, "cloud")} />
        <div class="{CARD} p-4">{@render cloud(binding.account)}</div>
      </section>
      <section id="device" class={SECTION}>
        <SectionTitle title={settingsText(lang, "device")} />
        <div class={CARD}>{@render thisDevice(binding)}</div>
      </section>
      <AccountSection
        {owner}
        {binding}
        me={view.current.me}
        {lang}
        {onArchive}
        {onLogout}
      />
    </div>{/if}
{/snippet}

{#if view.current.binding && view.current.open}{#key view.current.binding}<Snapshot
      value={view.current.binding}
      children={page}
    />{/key}{/if}
