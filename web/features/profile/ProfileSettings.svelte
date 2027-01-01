<script lang="ts">
  import { client } from "../../lib/client/api";
  import { ProfileSettingsResult } from "../../../shared/schemas";
  import { titleFor } from "../../../shared/titles";
  import Switch from "../../lib/studio/Switch.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import { fetchProfile, forgetProfile } from "./api";
  import { profileText, type ProfileLang } from "./copy";
  import {
    isRefusal,
    saveHandle,
    typedHandle,
    type HandleNote,
  } from "./handle";

  /** Settings → profile: your title, the public page switch (off by default) and its link. */
  let { email, lang }: { email: string; lang: ProfileLang } = $props();
  const fieldId = "profile-handle";
  let handle = $state(""),
    on = $state(false),
    title = $state(""),
    busy = $state(false),
    draft = $state(""),
    note = $state<HandleNote | "">(""),
    /** The @ the last refusal was for (the note names it). */
    refused = $state("");
  // One value: the account is a new object each time it is read, and that alone must not take the @ you type.
  const person = $derived(email);
  $effect(() => {
    void fetchProfile(person).then((p) => {
      if (!p) return;
      handle = p.handle;
      draft = p.handle;
      on = p.public;
      title = titleFor(p.totals, lang).title;
    });
  });
  const noteText = () =>
    profileText(lang, note || "handleHelp", { handle: refused });
  const clearNote = () => (note = "");
  async function setPublic(wanted: boolean) {
    busy = true;
    try {
      const r = await client("/").api.me.profile.$post({
        json: { public: wanted },
      });
      const v = ProfileSettingsResult.safeParse(await r.json());
      if (r.ok && v.success) ({ handle, public: on } = v.data);
      forgetProfile(email);
    } finally {
      busy = false;
    }
  }
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    const saved = await saveHandle(draft);
    if (saved.handle !== undefined) {
      handle = draft = saved.handle;
      forgetProfile(email);
    } else if (saved.note === "handleTaken" || saved.note === "handleReserved")
      refused = typedHandle(draft);
    note = saved.note;
    busy = false;
  }
</script>

<form
  data-handle-settings
  class="flex flex-col gap-1.5 px-4 py-3"
  onsubmit={submit}
>
  <label for={fieldId} class="text-sm font-medium"
    >{profileText(lang, "handle")}</label
  >
  <div class="flex items-center gap-2">
    <div class="relative min-w-0 flex-1">
      <span
        aria-hidden="true"
        class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground"
        >@</span
      ><Input
        id={fieldId}
        bind:value={draft}
        oninput={clearNote}
        autocomplete="off"
        autocapitalize="off"
        spellcheck={false}
        maxlength={24}
        class="pl-7"
      />
    </div>
    <Button
      type="submit"
      variant="outline"
      disabled={busy || !draft.trim() || draft.trim() === handle}
      >{profileText(lang, "handleSave")}</Button
    >
  </div>
  <span
    role="status"
    class={isRefusal(note)
      ? "text-xs text-destructive-text"
      : "text-xs text-muted-foreground"}>{noteText()}</span
  >
</form>

<!-- Not a <label>: a label around the switch button turns one click into two (on, then off again; #3638). -->
<div
  data-profile-settings
  class="flex items-center justify-between gap-4 px-4 py-3"
>
  <span class="flex min-w-0 flex-col gap-0.5">
    <span class="text-sm font-medium"
      >{profileText(lang, "publicOn")}{#if title}
        · <span class="text-brand-purple">{title}</span>{/if}</span
    >
    <span class="text-xs text-muted-foreground"
      >{#if on && handle}<a
          href={`/u/${handle}`}
          class="cursor-pointer text-link no-underline hover:underline"
          >{location.host}/u/{handle}</a
        >{:else}{profileText(lang, "private")}{/if}</span
    >
  </span>
  <Switch
    checked={on}
    disabled={busy || !handle}
    onCheckedChange={setPublic}
    aria-label={profileText(lang, "publicOn")}
  />
</div>
