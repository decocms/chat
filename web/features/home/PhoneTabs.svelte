<script lang="ts" module>
  import { badge } from "../../../shared/state/select";
  import type { Facts } from "../../../shared/state/types";
  /** The smart Inbox's places on a phone (approved mock v5; from Pamela's "uma navegação", #1225; Gui: one menu, at
   *  the foot), and DMs (Dex, 05315d44; Gimenes, df22340d msg 3438). */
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
  // A grid (Gimenes, msg 2918); the cube for Inbox; a chat bubble for DMs, outline when closed and filled when open
  // (Dex).
  const PLACES = [
    { id: "inbox", label: "Inbox", icon: "cube", scope: "all" },
    { id: "rooms", label: "Salas", icon: "grid-01", scope: "rooms" },
    { id: "dms", label: "DMs", icon: "message-circle-01", scope: "dms" },
  ] as const;
  const placesOf = (t: (pt: string) => string, facts: Facts | undefined) =>
    PLACES.map(({ id, label, icon, scope }) => ({
      id,
      label: t(label),
      icon,
      count: facts ? badge(facts, scope) : 0,
    }));
</script>

<script lang="ts">
  // Inbox · Salas · DMs · Você (Escada, Gui 2026-12-27, the approved demo): Inbox is the threads for you with "chat"
  // pinned on top (it was the Threads tab); the smart Inbox's room is that row.
  // The phone's one bar at the foot of the home and of the smart Inbox (Gui, nav mobile,
  // c59b2cf1; the PhoneTabs of Inbox v2, deleted in #1185, back with three places in #1225): Inbox (the smart Inbox's
  // room: your agent's review), Threads (the threads for you in all your rooms, the old "Pra você" chip), Salas (your
  // rooms) and DMs (your DMs and groups, newest first: Dex, 05315d44; Gimenes, df22340d msg 3438). The shell draws it (AppShell). Every notification number is red (Gimenes), in the one StateBadge.
  import type { Snippet } from "svelte";
  import PhoneBar from "../app-navigation/PhoneBar.svelte";
  import PhoneBarItem from "../app-navigation/PhoneBarItem.svelte";
  // The profile is the bar's last item, at the bottom right under the home's floating + (Gimenes, df22340d msg 3388:
  // only search on top). It opens your settings, as your face in the old top bar did (AccountRow).
  let {
    current,
    facts,
    t,
    onpick,
    me,
    onprofile,
    pill = false,
    action,
  }: {
    current: PhoneTab;
    /** The state module's facts: each tab's number is its `badge` (shared/state/select.ts), what is unread for you
     *  there; Inbox is the other three summed, "all" (Gimenes, df22340d msg 3798). None while your account loads. */
    facts?: Facts;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    onpick: (tab: PhoneTab) => void;
    /** You: your face, as the last item; a tap calls `onprofile` (your settings). While your account loads, a
     *  placeholder where the face lands. */
    me?: { email: string; name?: string | null; avatar?: number | null };
    onprofile?: () => void;
    /** It is the floating bar (PhoneBar), as in a room, with its round button at the right (`action`). */
    pill?: boolean;
    action?: Snippet;
  } = $props();
  const tabs = $derived(placesOf(t, facts));
  const pick = (tab: PhoneTab) => () => onpick(tab);
</script>

<PhoneBar {pill} data-phone-tabs aria-label={t("Abas do início")}
  >{#each tabs as tab (tab.id)}<PhoneBarItem
      data-phone-tab={tab.id}
      label={tab.label}
      icon={tab.icon}
      count={tab.count}
      active={current === tab.id}
      {t}
      onclick={pick(tab.id)}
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
    />{/if}{@render action?.()}</PhoneBar
>
