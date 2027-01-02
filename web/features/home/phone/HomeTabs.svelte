<script lang="ts">
  import type { Facts } from "../../../../shared/state/types";
  import type { Translate } from "../../../lib/translate";
  import PhoneBarItem from "../../app-navigation/PhoneBarItem.svelte";
  import { PILL_HOME_TAB } from "../../phone-bar/look";
  import { placesOf, type PhoneTab } from "../PhoneTabs.svelte";
  /** The home's lists and the search, in the phone's bar and at the foot of its drawer. */
  const props: {
    t: Translate;
    /** The list on screen; null: the search is open. */
    current: PhoneTab | null;
    /** None while your account loads. */
    facts?: Facts;
    onpick(tab: PhoneTab): void;
    onsearch(): void;
  } = $props();
  const tabs = $derived(placesOf(props.t, props.facts));
  const pick = (tab: PhoneTab) => () => props.onpick(tab);
</script>

{#each tabs as tab (tab.id)}<PhoneBarItem
    data-phone-tab={tab.id}
    label={tab.label}
    icon={tab.icon}
    count={tab.count}
    active={props.current === tab.id}
    t={props.t}
    class={PILL_HOME_TAB}
    onclick={pick(tab.id)}
  />{/each}<PhoneBarItem
  data-phone-tab="search"
  label={props.t("Buscar")}
  icon="search-md"
  active={props.current === null}
  t={props.t}
  class={PILL_HOME_TAB}
  onclick={props.onsearch}
/>
