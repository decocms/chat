<script lang="ts" module>
  /** The smart Inbox's three places on a phone (approved mock v5; from Pamela's "uma navegação",
   *  #1225; Gui: one menu, at the foot). */
  export type PhoneTab = "inbox" | "threads" | "rooms";
</script>

<script lang="ts">
  // The phone's one bar at the foot of the home and of the smart Inbox (Gui, nav mobile,
  // c59b2cf1; the PhoneTabs of Inbox v2, deleted in #1185, back with three places in #1225): Inbox (the smart Inbox's
  // room: your agent's review), Threads (the threads for you in all your rooms, the old "Pra você" chip) and Salas (every
  // room, group and DM, the old "Todas" chip). The shell draws it (AppShell). Every notification number is red (Gimenes), in the one StateBadge.
  import PhoneBar from "../app-navigation/PhoneBar.svelte";
  import PhoneBarItem from "../app-navigation/PhoneBarItem.svelte";
  // The profile is the bar's last item, at the bottom right under the home's floating + (Gimenes, df22340d msg 3388:
  // only search on top). It opens your settings, as your face in the old top bar did (AccountRow).
  let {
    current,
    inboxCount = 0,
    threadsCount = 0,
    t,
    onpick,
    me,
    onprofile,
  }: {
    current: PhoneTab;
    /** What needs you (the smart Inbox's "Precisa de você"). */
    inboxCount?: number;
    /** The threads unread for you (the desktop rail's number). */
    threadsCount?: number;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    onpick: (tab: PhoneTab) => void;
    /** You: your face, as the last item; a tap calls `onprofile` (your settings). */
    me?: { email: string; name?: string | null; avatar?: number | null };
    onprofile?: () => void;
  } = $props();
  const tabs = $derived([
    // Layers and a grid (Gimenes, msg 2918); the cube for Inbox.
    {
      id: "inbox" as const,
      label: t("Inbox"),
      icon: "cube" as const,
      count: inboxCount,
    },
    {
      id: "threads" as const,
      label: t("Threads"),
      icon: "layers-two-01" as const,
      count: threadsCount,
    },
    {
      id: "rooms" as const,
      label: t("Salas"),
      icon: "grid-01" as const,
      count: 0,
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
    />{/each}{#if me && onprofile}<PhoneBarItem
      data-phone-tab="profile"
      data-account-row
      label={t("Você")}
      aria-label={me.name || me.email}
      icon="user-01"
      face={{ email: me.email, version: me.avatar }}
      {t}
      onclick={onprofile}
    />{/if}</PhoneBar
>
