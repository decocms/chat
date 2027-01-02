<script lang="ts">
  import { corporateDomain } from "../../../../shared/dm";
  import { cn } from "../../../lib/studio/cn";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import { ORGS_PREVIEW } from "../../orgs/flag";
  import CompanyRooms from "../CompanyRooms.svelte";
  import GuideMenu from "./GuideMenu.svelte";
  import RailButton from "../RailButton.svelte";
  import RailNamesButton from "./RailNamesButton.svelte";
  import { searchShortcut } from "../shortcut";
  import type { AppNavigationSession } from "../controller";
  /** The bar's buttons: Salas da empresa, search, the guide, +, and ◧ on a computer. With names, the foot is one row
   *  with the tooltips above it; with only icons, a column. */
  let {
    controller,
    lang,
    named,
    desktop,
    phoneBack,
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    named: boolean;
    desktop: boolean;
    /** A phone's bar is only its back: no buttons. */
    phoneBack: boolean;
  } = $props();
  const {
    company,
    orgs,
    personal: { state: personal },
  } = $derived(controller);
  // Yours, once your account is here.
  const email = $derived(personal.current.me?.email);
  type Click = MouseEvent & { currentTarget: HTMLElement };
  const search = (event: Click) => {
    if (event.currentTarget.isConnected)
      controller.openSearch(event.currentTarget);
  };
  const create = (event: Click) => {
    if (event.currentTarget.isConnected)
      controller.openCreate(event.currentTarget);
  };
  const side = () => (named ? "top" : "right");
</script>

<div
  data-rail-foot
  class={cn(
    "flex shrink-0 flex-row items-center gap-1 md:flex-col",
    named && "md:flex-row md:self-stretch",
    phoneBack && "max-md:hidden",
  )}
>
  <!-- Rooms open to your company that you did not join (2×2 grid): they stay out of the list, join one from here.
      Your deco organizations are on top of it, only with ?preview=orgs (web/features/orgs/flag.ts). -->
  {#if email && (corporateDomain(email) || (ORGS_PREVIEW && orgs.current.list.length))}<CompanyRooms
      rooms={company.current}
      orgs={orgs.current.list}
      orgsState={orgs.current.state}
      {lang}
      side={side()}
      onjoin={controller.joinCompany}
      onopenorg={controller.openOrg}
      onopen={controller.openCompany}
      onclose={controller.closeCompany}
    />{/if}
  <RailButton
    icon="search-md"
    label={homeText(lang, "search")}
    hint={searchShortcut}
    side={side()}
    data-tour="search"
    onclick={search}
  />
  <GuideMenu {controller} {lang} {named} />
  <RailButton
    icon="plus"
    label={homeText(lang, "new")}
    side={side()}
    data-tour="new"
    onclick={create}
  />
  {#if desktop}<RailNamesButton {lang} {named} />{/if}
</div>
