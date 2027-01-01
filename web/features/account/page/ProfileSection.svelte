<script lang="ts">
  import type { MeResult } from "../../../../shared/schemas";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import ImagePicker from "../../../lib/components/ImagePicker.svelte";
  import ProfileSettings from "../../profile/ProfileSettings.svelte";
  import { avatarImage } from "../image";
  import type { AccountBinding, AccountSession } from "../session";
  import { settingsText } from "../settings";
  import { CARD, HINT, ROW, SECTION } from "./look";
  import type { NameDraft } from "./nameDraft.svelte";
  import NameField from "./NameField.svelte";
  import SaveStatus from "./SaveStatus.svelte";
  import { say, type SettingsLanguage } from "./say";
  import SectionTitle from "./SectionTitle.svelte";
  /** You: photo, name, and your public profile. */
  let {
    owner,
    binding,
    me,
    draft,
    lang,
  }: {
    owner: AccountSession;
    binding: AccountBinding;
    me: MeResult;
    draft: NameDraft;
    lang: SettingsLanguage;
  } = $props();
  const phase = $derived(owner.state.current.phase);
  const busy = $derived(
    phase === "pending" || phase === "confirming" || phase === "unconfirmed",
  );
  const person = () => ({
    kind: "person" as const,
    email: me.email,
    version: me.avatar,
  });
  function changePhoto(file: File) {
    if (owner.owns(binding) && !busy)
      owner.photo((current) => avatarImage(file, current));
  }
  function rename() {
    if (owner.owns(binding) && !busy) owner.rename(draft.name);
  }
  const refresh = () => owner.refresh();
  const review = () => owner.review();
</script>

<section id="profile" class={SECTION}>
  <SectionTitle title={settingsText(lang, "profile")} />
  <div class={CARD}>
    <div class={ROW}>
      <div class="flex min-w-0 items-center gap-3">
        <ImagePicker
          label={say(lang, "Trocar foto", "Change photo")}
          dropLabel={say(lang, "Solte a imagem aqui", "Drop the image here")}
          disabled={busy}
          onfile={changePhoto}
          ><Avatar subject={person()} size="lg" /></ImagePicker
        >
        <div class="min-w-0 break-words">
          <p class="m-0 font-medium">
            {me.name || me.email}
          </p>
          <p class={HINT}>{me.email}</p>
        </div>
      </div>
    </div>
    <NameField {draft} {busy} {lang} onsave={rename} />
    <ProfileSettings email={me.email} {lang} />
    <SaveStatus {phase} {lang} onrefresh={refresh} onretry={review} />
  </div>
</section>
