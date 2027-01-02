<script lang="ts">
  import { untrack } from "svelte";
  import type { MeResult } from "../../../../shared/schemas";
  import type { Translate } from "../../../lib/translate";
  import { recordSettingsUsage } from "../../account/api";
  import { PILL_HOME, PILL_JOINED } from "../../phone-bar/look";
  import PhoneGrip from "../../phone-bar/PhoneGrip.svelte";
  import { pullsUp } from "../../phone-bar/pull";
  import { RowGuard } from "../../phone-bar/rowGuard.svelte";
  import { deferPastSheet } from "../../phone-bar/sheetBack";
  import type { PhoneTab } from "../PhoneTabs.svelte";
  import {
    leaveHomeSearch,
    openHomeSearch,
  } from "../search/searchPlace.svelte";
  import type { HomeBridge } from "../types";
  import HomeDrawer from "./HomeDrawer.svelte";
  import HomeTabs from "./HomeTabs.svelte";
  /** The phone's bar on the home, for the people who have the flag (docs/design.md, "The phone's bottom bar"): its lists
   *  and the search, with the handle of a drawer. */
  const props: {
    home: HomeBridge;
    /** None while your account loads: the bar is there, and it has no drawer yet. */
    me?: MeResult;
    t: Translate;
    current: PhoneTab;
    onpick(tab: PhoneTab): void;
    onsettings(): void;
  } = $props();
  const { personal, search } = untrack(() => props.home);
  const facts = personal.facts,
    found = search?.state;
  const searching = $derived(!!found?.current.open && found.current.inline);
  const page = $state({ open: false });
  // The bar comes back in the place of the drawer's foot.
  const guard = new RowGuard(
    () => String(page.open),
    () => true,
  );
  const open = () => {
    if (!props.me) return;
    recordSettingsUsage({ section: "phone_bar", kind: "map" });
    page.open = true;
  };
  const grip = guard.press(open);
  const pick = (tab: PhoneTab) =>
    guard.press(() => {
      page.open = false;
      if (searching && search) leaveHomeSearch(search, true);
      props.onpick(tab);
    })();
  const find = guard.press(() => {
    if (!search) return;
    recordSettingsUsage({ section: "phone_bar", kind: "search" });
    const opens = () => openHomeSearch(search, props.home.onsearch);
    page.open = false;
    if (!deferPastSheet(opens)) opens();
  });
</script>

{#snippet tabs()}<HomeTabs
    t={props.t}
    current={searching ? null : props.current}
    facts={props.me ? facts.current : undefined}
    onpick={pick}
    onsearch={find}
  />{/snippet}
{#snippet foot()}<div class={["pt-2", PILL_JOINED]}>
    {@render tabs()}
  </div>{/snippet}

<nav
  data-phone-bar
  data-phone-tabs
  aria-label={props.t("Abas do início")}
  class={PILL_HOME}
  use:pullsUp={open}
>
  <PhoneGrip
    label={props.t("Abrir ações")}
    expanded={page.open}
    onopen={grip}
  />
  {@render tabs()}
</nav>
{#if props.me}<HomeDrawer
    home={props.home}
    me={props.me}
    t={props.t}
    onsettings={props.onsettings}
    {page}
    {foot}
  />{/if}
