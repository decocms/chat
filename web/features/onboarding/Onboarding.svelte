<script lang="ts">
  import { untrack } from "svelte";
  import { studioType } from "../../lib/components/type";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import { createApplicationCopy } from "../application/copy";
  import OnboardingBanner from "./OnboardingBanner.svelte";
  import OnboardingRooms from "./steps/OnboardingRooms.svelte";
  import OnboardingWelcome from "./steps/OnboardingWelcome.svelte";
  import type { OnboardingSession } from "./session";
  import { createStepFocus } from "./steps/stepFocus.svelte";
  /** The guided onboarding's two steps as one dialog over the real Home, the same as the deco.chat app's
   * (decocms/chat-desktop#111): "Antes de começar" (your name and @), then your company's rooms. The tour follows
   * (Tour.svelte). Escape passes the step on screen; there is no ✕, as in the app. */
  let {
    owner,
    lang,
  }: {
    owner: OnboardingSession;
    lang: "pt" | "en";
  } = $props();
  const ownerState = untrack(() => owner.state);
  const view = $derived($ownerState);
  const t = $derived(createApplicationCopy(lang));
  const welcome = $derived(view.step === "welcome");
  let content = $state.raw<HTMLElement | null>(null);
  // Without company rooms the field opens by itself (the creator's draft).
  $effect(() => {
    if (
      view.visible &&
      view.step === "rooms" &&
      view.rooms !== null &&
      !view.rooms.length &&
      !view.creatorBinding
    )
      untrack(() => owner.openCreate());
  });
  createStepFocus(() => ({ view, content }));
  const stepText = () => t("Passo {n} de 2", { n: welcome ? 1 : 2 });
  const pass = (open: boolean) => {
    // Escape: this step is passed, as in the app.
    if (!open && owner.current() && view.visible) owner.act("skip");
  };
  const stay = (event: Event) => event.preventDefault();
</script>

<Dialog open={view.visible} onOpenChange={pass}>
  <DialogContent
    bind:ref={content}
    data-onboarding
    data-onboarding-step={view.step}
    closeButtonClassName="hidden"
    preventScroll={false}
    onInteractOutside={stay}
    onOpenAutoFocus={stay}
    class={[
      studioType,
      "flex max-h-[94dvh] flex-col gap-0 overflow-hidden bg-card backdrop-blur-none text-sm leading-6 text-foreground",
      welcome ? "md:max-w-120" : "md:max-w-130",
    ].join(" ")}
  >
    <OnboardingBanner label={stepText()} />
    {#if welcome}<OnboardingWelcome
        {owner}
        {view}
        {lang}
      />{:else}<OnboardingRooms {owner} {view} {lang} />{/if}
  </DialogContent>
</Dialog>
