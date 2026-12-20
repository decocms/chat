<script lang="ts" module>
  /** The smart Inbox's places on a phone (approved mock v5; from Pamela's "uma navegação", #1225; Gui: one menu, at
   *  the foot), and DMs (Dex, 05315d44; Gimenes, df22340d msg 3438). */
  export type PhoneTab = "inbox" | "threads" | "rooms" | "dms";
</script>

<script lang="ts">
  // The phone's one bar at the foot of the home and of the smart Inbox (Gui, nav mobile,
  // c59b2cf1; the PhoneTabs of Inbox v2, deleted in #1185, back with three places in #1225): Inbox (the smart Inbox's
  // room: your agent's review), Threads (the threads for you in all your rooms, the old "Pra você" chip), Salas (your
  // rooms) and DMs (your DMs and groups, unread first: Dex, 05315d44; Gimenes, df22340d msg 3438). The shell draws it (AppShell). Every notification number is red (Gimenes), in the one StateBadge.
  import PhoneBar from "../app-navigation/PhoneBar.svelte";
  import PhoneBarItem from "../app-navigation/PhoneBarItem.svelte";
  import { badge } from "../../../shared/state/select";
  import type { Facts } from "../../../shared/state/types";
  // The profile is the bar's last item, at the bottom right under the home's floating + (Gimenes, df22340d msg 3388:
  // only search on top). It opens your settings, as your face in the old top bar did (AccountRow).
  let {
    current,
    facts,
    t,
    onpick,
    me,
    onprofile,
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
  } = $props();
  const tabs = $derived([
    // Layers and a grid (Gimenes, msg 2918); the cube for Inbox; a chat bubble for DMs, outline when closed and filled
    // when open (Dex).
    {
      id: "inbox" as const,
      label: t("Inbox"),
      icon: "cube" as const,
      count: facts ? badge(facts, "all") : 0,
    },
    {
      id: "threads" as const,
      label: t("Threads"),
      icon: "layers-two-01" as const,
      count: facts ? badge(facts, "threads") : 0,
    },
    {
      id: "rooms" as const,
      label: t("Salas"),
      icon: "grid-01" as const,
      count: facts ? badge(facts, "rooms") : 0,
    },
    {
      id: "dms" as const,
      label: t("DMs"),
      icon: "message-circle-01" as const,
      count: facts ? badge(facts, "dms") : 0,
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
      onclick={() => {
        if (current !== tab.id) onpick(tab.id);
      }}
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
