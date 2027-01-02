<script lang="ts">
  import { untrack } from "svelte";
  import Label from "../../../lib/studio/Label.svelte";
  import Textarea from "../../../lib/studio/Textarea.svelte";
  import type { createApplicationCopy } from "../../application/copy";
  import type { OnboardingSession } from "../session";
  /** The field of a new room: what the project is, and who with. Enter creates it. */
  let {
    owner,
    labelled,
    ready,
    t,
  }: {
    owner: OnboardingSession;
    /** Under your company's rooms, it has its own title. */
    labelled: boolean;
    /** The creator's draft is open. */
    ready: boolean;
    t: ReturnType<typeof createApplicationCopy>;
  } = $props();
  const draft = untrack(() => owner.personal.draft),
    creator = untrack(() => owner.creator.state);
  const edit = (event: Event & { currentTarget: HTMLTextAreaElement }) =>
    owner.editRoom(event.currentTarget.value);
  const create = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    owner.act("continue");
  };
</script>

<div class="mt-4 flex flex-col gap-1.5">
  {#if labelled}<Label for="onboarding-room">{t("Criar uma sala")}</Label>{/if}
  <Textarea
    id="onboarding-room"
    rows={2}
    value={draft.current.create}
    oninput={edit}
    aria-label={t("Sua primeira sala")}
    placeholder={t("Ex.: viagem de avião pra SP com os dogs, eu e a Alexia")}
    disabled={creator.current.busy || !ready}
    onkeydown={create}
  />
</div>
