<script lang="ts">
  import Input from "../../../lib/studio/Input.svelte";
  import Label from "../../../lib/studio/Label.svelte";
  import type { createApplicationCopy } from "../../application/copy";
  import { checkHandle, normalizeHandle, type HandleNote } from "../model";
  /** "Seu @", and under it what it is for or why it can't be yours. */
  let {
    handle,
    note,
    disabled,
    t,
    onedit,
  }: {
    handle: string;
    note: HandleNote | null;
    disabled: boolean;
    t: ReturnType<typeof createApplicationCopy>;
    onedit: (handle: string) => void;
  } = $props();
  const edit = (event: Event & { currentTarget: HTMLInputElement }) =>
    onedit(event.currentTarget.value);
  function help() {
    const check = checkHandle(handle);
    switch (note) {
      case "taken":
        return t("@{handle} já está em uso.", {
          handle: normalizeHandle(handle),
        });
      case "reserved":
        return t("@{handle} é reservado pelo deco.chat.", {
          handle: normalizeHandle(handle),
        });
      case "invalid":
        return t("Use 2 a 24 letras, números, ponto, _ ou -.");
      default:
        return check.ok
          ? t("Nas mensagens, te chamam de @{handle}. Esse @ é só seu.", {
              handle: check.handle,
            })
          : t("É como te chamam nas mensagens. Esse @ é só seu.");
    }
  }
</script>

<div class="mt-4 flex flex-col gap-1.5">
  <Label for="onboarding-handle">{t("Seu @")}</Label>
  <Input
    id="onboarding-handle"
    value={handle}
    oninput={edit}
    placeholder="ana-silva"
    autocomplete="off"
    autocapitalize="off"
    spellcheck={false}
    aria-invalid={note ? "true" : undefined}
    aria-describedby="onboarding-handle-help"
    {disabled}
  />
  <p
    id="onboarding-handle-help"
    role={note ? "alert" : undefined}
    class={[
      "m-0 mt-0.5 text-xs leading-4",
      note ? "text-destructive-text" : "text-muted-foreground",
    ]}
  >
    {help()}
  </p>
</div>
