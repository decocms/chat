<script lang="ts" module>
  /** DMs is still accepted here so a saved DMs tab can open its filter under Salas. */
  export type PhoneTab = "inbox" | "threads" | "rooms" | "dms";
  /** The home's list that the foot bar picked last, kept in this browser (AppShell); Threads before any pick. */
  export const SMART_TAB_KEY = "vb:smart-tab";
  export function keptPhoneTab(): Exclude<PhoneTab, "inbox"> {
    try {
      const kept = localStorage.getItem(SMART_TAB_KEY);
      return kept === "rooms" || kept === "dms" ? kept : "threads";
    } catch {
      return "threads";
    }
  }
</script>

<script lang="ts">
  import PhoneBar from "../app-navigation/PhoneBar.svelte";
  import PhoneBarItem from "../app-navigation/PhoneBarItem.svelte";
  import { badge, roomRows } from "../../../shared/state/select";
  import type { Facts } from "../../../shared/state/types";
  let {
    current,
    facts,
    t,
    onpick,
    me,
    onprofile,
  }: {
    current: PhoneTab;
    /** The Inbox counts unread threads. Salas counts each unread room or DM once. */
    facts?: Facts;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    onpick: (tab: PhoneTab) => void;
    /** You: your face, as the last item; a tap calls `onprofile` (your settings). While your account loads, a
     *  placeholder where the face lands. */
    me?: { email: string; name?: string | null; avatar?: number | null };
    onprofile?: () => void;
  } = $props();
  const tabs = $derived([
    {
      id: "inbox" as const,
      label: t("Inbox"),
      icon: "cube" as const,
      count: facts ? badge(facts, "threads") : 0,
    },
    {
      id: "rooms" as const,
      label: t("Salas"),
      icon: "grid-01" as const,
      count: facts
        ? roomRows(facts, "all").filter((row) => row.unread).length
        : 0,
    },
  ]);
</script>

<PhoneBar data-phone-tabs aria-label={t("Abas do início")}
  >{#each tabs as tab (tab.id)}<PhoneBarItem
      data-phone-tab={tab.id}
      label={tab.label}
      icon={tab.icon}
      count={tab.count}
      active={current === tab.id}
      {t}
      onclick={() => onpick(tab.id)}
    />{/each}{#if onprofile}<PhoneBarItem
      data-phone-tab="profile"
      data-account-row
      label={t("Você")}
      aria-label={me ? me.name || me.email : t("Você")}
      icon="user-01"
      face={me ? { email: me.email, version: me.avatar } : undefined}
      pending={!me}
      {t}
      onclick={onprofile}
    />{/if}</PhoneBar
>
