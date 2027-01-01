<script lang="ts">
  import { studioType } from "../../../lib/components/type";
  import DropdownMenu from "../../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuSeparator from "../../../lib/studio/DropdownMenuSeparator.svelte";
  import DropdownMenuTrigger from "../../../lib/studio/DropdownMenuTrigger.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import { createApplicationCopy } from "../../application/copy";
  import FeedbackDialog from "../../feedback/FeedbackDialog.svelte";
  import NewsDialog from "../../feedback/NewsDialog.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import { tour } from "../../onboarding/tour";
  import RailButton from "../RailButton.svelte";
  import type { AppNavigationSession } from "../controller";
  /** The guide is a room of your own (src/guide.ts): /guide makes or updates it and opens it. Its menu (the "?",
   *  Pamela in thread b4b2017f) also shows the onboarding's tour again, what is new and a way to send feedback. */
  let {
    controller,
    lang,
    named,
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    named: boolean;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  let newsOpen = $state(false),
    feedbackOpen = $state(false);
  const openGuide = () => location.assign("/guide");
  const startTour = () => tour.start();
  // The onboarding from its start, whoever you are (?onboarding=1, web/features/welcome/model.ts).
  const startOnboarding = () => location.assign("/?onboarding=1");
  const openNews = () => {
    newsOpen = true;
  };
  const openFeedback = () => {
    feedbackOpen = true;
  };
  const home = () => controller.callbacks.home();
  const openInbox = () => void controller.callbacks.smartInbox?.().catch(home);
</script>

<DropdownMenu>
  <DropdownMenuTrigger>
    {#snippet child({ props })}<RailButton
        {...props}
        icon="help-circle"
        label={homeText(lang, "guide")}
        side={named ? "top" : "right"}
        data-tour="guide"
      />{/snippet}
  </DropdownMenuTrigger>
  <DropdownMenuContent
    side={named ? "top" : "right"}
    align={named ? "start" : "end"}
    sideOffset={8}
    data-guide-menu
    class={cn(studioType, "w-52")}
  >
    <DropdownMenuItem onSelect={openGuide}
      ><Icon icon="book-open-01" />{t("Abrir o guia")}</DropdownMenuItem
    >
    <DropdownMenuItem onSelect={startTour}
      ><Icon icon="play" />{t("Ver o tour")}</DropdownMenuItem
    >
    <DropdownMenuItem data-guide-onboarding onSelect={startOnboarding}
      ><Icon icon="refresh-cw-01" />{t("Rever onboarding")}</DropdownMenuItem
    >
    <DropdownMenuSeparator />
    <DropdownMenuItem data-guide-news onSelect={openNews}
      ><Icon icon="stars-01" />{t("Novidades")}</DropdownMenuItem
    >
    <DropdownMenuItem data-guide-feedback onSelect={openFeedback}
      ><Icon icon="message-dots-square" />{t(
        "Mandar feedback",
      )}</DropdownMenuItem
    >
  </DropdownMenuContent>
</DropdownMenu>
<NewsDialog bind:open={newsOpen} {lang} />
<FeedbackDialog
  bind:open={feedbackOpen}
  {lang}
  onSeeInChat={controller.callbacks.smartInbox ? openInbox : undefined}
/>
