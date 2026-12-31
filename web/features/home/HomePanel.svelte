<script lang="ts">
  import { openNewThread } from "../app-navigation/newThreadLauncher";
  import Avatar from "../../lib/components/Avatar.svelte";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { onMount, onDestroy, untrack, tick } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import Button from "../../lib/studio/Button.svelte";
  import ListPills from "../list-pills/ListPills.svelte";
  import { pillMemory } from "../list-pills/memory";
  import { inboxFilter, type InboxPill } from "../list-pills/model";
  import { INSTALLED_QUERY, tabTitle } from "../notifications/title";
  import { setFaviconBadge } from "../notifications/favicon";
  import InstallCard from "../pwa/InstallCard.svelte";
  import NotifyOffer from "../notifications/NotifyOffer.svelte";
  import Heading from "../../lib/ui/Heading.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import type { HomeBridge } from "./types";
  import { homeText, homeIssue, homeIssueKnown } from "./copy";
  import {
    roomIcon,
    roomIconById,
    targetHref,
    waitTarget,
    homeWaitText,
    claudeWait,
    personVersion,
    dmEntry,
    roomLabel,
    waitKind,
    orderedRooms,
    roomsOnly,
    type RoomTarget,
    type WaitKind,
  } from "./model";
  import RoomTile from "./RoomTile.svelte";
  import { badge, roomRow, roomRows } from "../../../shared/state/select";
  import ChatList from "./ChatList.svelte";
  import AccountRow from "../app-navigation/AccountRow.svelte";
  import UpdateRow from "../user-center/UpdateRow.svelte";
  import UserCenter from "../user-center/UserCenter.svelte";
  import Requests from "../app-navigation/Requests.svelte";
  import CompanyRooms from "../app-navigation/CompanyRooms.svelte";
  import { ORGS_PREVIEW } from "../orgs/flag";
  import { corporateDomain } from "../../../shared/dm";
  import { userCenterCount } from "../user-center/count";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import HomeSkeleton from "./HomeSkeleton.svelte";
  import HomeSearch from "./HomeSearch.svelte";
  import HomeSearchResults from "./HomeSearchResults.svelte";
  import {
    HOME_BAR,
    HOME_FAB,
    HOME_FAB_ALONE,
    HOME_FAB_BUTTON,
    HOME_FAB_OVER_TABS,
    HOME_SEARCH,
  } from "./shape";
  import { mountCube } from "./cube";
  import { byImportance, fanClasses, inFan } from "./deskHand";
  import NewMessage from "../app-navigation/NewMessage.svelte";
  import { openBroadcastComposer } from "../broadcasts/composer";
  import { createApplicationCopy } from "../application/copy";
  import ThreadInbox from "../application/ThreadInbox.svelte";
  import ChatPinned from "../smart-inbox/ChatPinned.svelte";
  import { setupPrompt } from "../smart-inbox/agents";
  import {
    inboxTarget,
    mentionedRooms,
    inboxCounts,
    inboxThreadRows,
    threadKey,
  } from "../application/threadInbox";
  import { inboxFoot } from "../application/inbox";
  let {
    pwa,
    personal,
    rooms,
    creator,
    lang,
    ago,
    onnavigate,
    onhome,
    onarchived,
    onnew,
    onroommenu,
    onsearch,
    search,
    onjoin,
    onanswer,
    onconnect,
    ondismiss,
    ongroup,
    company,
    orgs,
    onorg,
    oncompany,
    oncompanyopen,
    oncompanyclose,
    inbox,
    smartTab,
    oninbox,
    away = false,
  }: HomeBridge = $props();
  const pwaView = $derived(pwa.state);
  // The phone's user center: how many rows it has (the bar's avatar shows the number).
  const centerCount = $derived(
    userCenterCount({
      update: personal.state.current.updateAvailable,
      pwa: $pwaView,
      me: personal.state.current.me,
    }),
  );
  const mobile = new MediaQuery(MOBILE_QUERY);
  // The phone's announcements stay short (Gimenes, df22340d msg 3405): two cards at most, across your room invites,
  // message requests and the rooms open to your company (flat there, msg 3404), in that order. Invites and requests
  // past two show in place under "Ver todos (N)" (Requests `limit`); company rooms past the free cards are behind
  // "Salas da empresa · Ver todas (N)", the sheet that was the top bar's 2×2 button.
  const CARDS = 2;
  const companyOn = $derived(
    !!personal.state.current.me &&
      !!(
        corporateDomain(personal.state.current.me.email) ||
        (ORGS_PREVIEW && $orgs?.list.length)
      ),
  );
  const companyCards = $derived.by(() => {
    if (!companyOn) return [];
    const taken =
      (personal.state.current.me?.invites?.length ?? 0) +
      (personal.state.current.me?.requests.length ?? 0);
    return [...($company ?? [])]
      .sort((a, b) => Number(b.new) - Number(a.new))
      .slice(0, Math.max(0, CARDS - taken));
  });
  const companyShown = $derived(
    companyOn &&
      (($company?.length ?? 0) > companyCards.length ||
        !!(ORGS_PREVIEW && $orgs?.list.length)),
  );
  const text = (
    key: Parameters<typeof homeText>[1],
    vars?: Record<string, string | number>,
  ) => homeText(lang, key, vars);
  // A phone's list (the smart Inbox's foot bar, PhoneTabs, picks it): Threads is the threads that are for you in all
  // your rooms (ThreadInbox, "Pra você"); Salas is every room, group and DM. The page holds the Inbox open for it
  // (AppShell).
  const appText = $derived(createApplicationCopy(lang === "en" ? "en" : "pt"));
  const inboxView = untrack(() => inbox?.state);
  const listShown = $derived(smartTab === "threads" ? "foryou" : "all");
  // Threads waits for its first page (inbox.ts `loaded`) under the home's skeleton, so a load shows one skeleton and
  // the list draws in its final order (Gimenes, df22340d msgs 4040, 4121).
  const threadsLoading = $derived(
    listShown === "foryou" &&
      !!$inboxView &&
      !$inboxView.loaded &&
      !$inboxView.error,
  );
  // The search in place (HomeSearch): with words in the field, its results take the place of the list and the
  // announcements, which stay drawn under them (hidden), so Back finds them as they were.
  const searchView = untrack(() => search?.state);
  const found = $derived(
    !!$searchView?.open && $searchView.inline && !!$searchView.query.trim(),
  );
  const threadRows = $derived(
    $inboxView && personal.state.current.me
      ? inboxThreadRows(
          personal.facts.current,
          "threads",
          new Set($inboxView.threads.map((thread) => threadKey(thread))),
          personal.state.current.me.notification_level,
        )
      : [],
  );
  // The Threads tab's pills (version B, msg 4745): Pra você and its filters, as the computer's Inbox. No DMs pill: the
  // foot bar's DMs is that list on a phone (PhoneTabs, kept as is).
  // The last one you clicked, the computer's too (list-pills/memory.ts); its DMs is Pra você here.
  const savedPill = pillMemory.inbox();
  let threadsPill = $state<Exclude<InboxPill, "dms">>(
    savedPill === "dms" ? "all" : savedPill,
  );
  const threadsCounts = $derived(inboxCounts(threadRows, []));
  const threadsPills = $derived([
    {
      id: "all" as const,
      label: appText("Pra você"),
      tooltip: appText("Threads e conversas para você, de todas as salas"),
    },
    {
      id: "unread" as const,
      label: appText("Não lidas"),
      tooltip: appText("Só o que tem novidade para você"),
      count: threadsCounts.unread,
    },
    {
      id: "waiting" as const,
      label: appText("Esperando você"),
      tooltip: appText("Pedem algo a você"),
      count: threadsCounts.waiting,
    },
    {
      id: "open" as const,
      label: appText("Abertas"),
      tooltip: appText("Threads abertas, sem as DMs"),
    },
  ]);
  // The rooms where a thread unread for you mentions you: their rows get the "@" badge in Todas.
  const mentionRooms = $derived(mentionedRooms(threadRows));
  // The desk home: what waits on you as a hand of cards, most important in the middle.
  const waits = $derived(byImportance(personal.state.current.me?.waits ?? []));
  // An installed app's window shows the title only when it starts with the app name (tabTitle).
  const installed = new MediaQuery(INSTALLED_QUERY, false);
  // The tab's icon carries a red dot while the title shows "(n)".
  const waiting = $derived(badge(personal.facts.current, "all"));
  $effect(() => {
    if (!away) setFaviconBadge(waiting > 0);
  });
  onDestroy(() => setFaviconBadge(false));
  // Triage filters over the cards; a filter with nothing in it hides. Picking
  // one scrolls down to the cards, so they deal out already filtered.
  let filter = $state<"all" | WaitKind>("all");
  let filterBar = $state<HTMLElement | null>(null);
  const filters = $derived.by(() => {
    const count = (kind: WaitKind) =>
      waits.filter((wait) => waitKind(wait) === kind).length;
    return [
      { kind: "all" as const, label: text("filterAll"), count: waits.length },
      {
        kind: "claude" as const,
        label: text("filterClaude"),
        count: count("claude"),
      },
      {
        kind: "asks" as const,
        label: text("filterAsks"),
        count: count("asks"),
      },
      {
        kind: "reviews" as const,
        label: text("filterReviews"),
        count: count("reviews"),
      },
    ].filter((option) => option.kind === "all" || option.count);
  });
  const shown = $derived(
    filter === "all"
      ? waits
      : waits.filter((wait) => waitKind(wait) === filter),
  );
  $effect(() => {
    // A filter that emptied (its last wait was answered) falls back to all.
    if (filter !== "all" && !shown.length) filter = "all";
  });
  async function pick(kind: "all" | WaitKind) {
    filter = kind;
    await tick();
    if (!filterBar?.isConnected) return;
    const box = scroller(),
      behavior: ScrollBehavior = reducedMotion.current ? "auto" : "smooth";
    const offset =
      filterBar.getBoundingClientRect().top -
      (box ? box.getBoundingClientRect().top : 0) -
      16;
    if (box)
      box.scrollTo({ top: Math.max(box.scrollTop + offset, 8), behavior });
    else scrollTo({ top: Math.max(scrollY + offset, 8), behavior });
  }
  // On a phone, your rooms as a home screen of icons under the greeting: one tap
  // to any of them, in the rail's order so they stay where your thumb expects.
  // Two rows at most; past that the last icon opens search, which lists all.
  const GRID = 8;
  const gridRooms = $derived(
    orderedRooms(roomsOnly(personal.state.current.me?.books ?? [])),
  );
  const gridShown = $derived(
    gridRooms.length > GRID ? gridRooms.slice(0, GRID - 1) : gridRooms,
  );
  const headline = $derived(
    waits.length === 0
      ? text("deskNone")
      : waits.length === 1
        ? text("deskOne")
        : text("deskMany", { n: waits.length }),
  );
  let home = $state<HTMLElement | null>(null),
    hand = $state<HTMLElement | null>(null),
    cube = $state<HTMLCanvasElement | null>(null),
    dealt = $state(false);
  const reducedMotion = new MediaQuery("(prefers-reduced-motion: reduce)");
  const phone = new MediaQuery(MOBILE_QUERY);
  // Scrolling down deals the hand into a grid; back at the top it fans again.
  // What scrolls depends on the width: the app frame on a desktop (#92), the
  // window on a phone. Both are read through the nearest scrolling ancestor.
  function scroller() {
    for (let el = home?.parentElement; el; el = el.parentElement) {
      const overflow = getComputedStyle(el).overflowY;
      if (overflow === "auto" || overflow === "scroll") return el;
    }
    return null;
  }
  const scrolled = () => {
    const box = scroller();
    return box ? box.scrollTop : scrollY;
  };
  function onscroll() {
    const y = scrolled();
    const next = y > 4 ? true : y <= 0 ? false : dealt;
    if (next !== dealt) void deal(next);
  }
  // The deal moves each card from where it stood to where it lands (FLIP):
  // measured before and after the classes change, played with the Web
  // Animations API so nothing but the motion lives in script.
  async function deal(next: boolean) {
    const cards = hand
      ? [...hand.querySelectorAll<HTMLElement>("[data-home-card]")]
      : [];
    const before = cards.map((card) => card.getBoundingClientRect());
    dealt = next;
    if (reducedMotion.current || !cards.length) return;
    await tick();
    cards.forEach((card, i) => {
      const from = before[i];
      if (!from || !card.isConnected) return;
      card.getAnimations().forEach((animation) => animation.cancel());
      const to = card.getBoundingClientRect();
      if (!to.width || !to.height) return;
      const final = getComputedStyle(card).transform;
      const dx = from.left + from.width / 2 - (to.left + to.width / 2),
        dy = from.top + from.height / 2 - (to.top + to.height / 2);
      card.animate(
        [
          {
            transform: `translate(${dx}px, ${dy}px) scale(${from.width / to.width}, ${from.height / to.height}) ${final === "none" ? "" : final}`,
          },
          { transform: final },
        ],
        {
          duration: 280,
          delay: Math.min(i, 6) * 8,
          easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          fill: "backwards",
        },
      );
    });
  }
  $effect(() => {
    // Capture: scroll events from the frame do not bubble to the window.
    document.addEventListener("scroll", onscroll, {
      passive: true,
      capture: true,
    });
    return () =>
      document.removeEventListener("scroll", onscroll, { capture: true });
  });
  $effect(() => {
    if (cube) return mountCube(cube);
  });
  const who = (wait: (typeof waits)[number]) =>
    claudeWait(wait)
      ? text("yourClaude")
      : wait.author === "ai"
        ? "chat"
        : wait.author_name || wait.author.split("@")[0] || "";
  const plainClick = (event: MouseEvent) =>
    !(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey);
  let mounted = false,
    agentTimer: ReturnType<typeof setTimeout> | undefined,
    copyStatus = $state("");
  onMount(() => {
    mounted = true;
    void personal.refresh();
    const poll = () => {
      if (!mounted) return;
      // Not while a phone keeps this list under another page: a person with no agent would ask in every room.
      if (!away && !personal.state.current.agents?.agents.length)
        void personal.refreshAgents();
      agentTimer = setTimeout(poll, 15_000);
    };
    poll();
    return () => {
      mounted = false;
      clearTimeout(agentTimer);
    };
  });
  // Back on screen: your account again, as when the page is built.
  let left = false;
  $effect(() => {
    if (away) left = true;
    else if (left) {
      left = false;
      untrack(() => void personal.refresh());
    }
  });
  const setup = $derived(setupPrompt(location.origin));
  async function copy() {
    try {
      if (!navigator.clipboard) throw Error("unavailable");
      await navigator.clipboard.writeText(setup);
      if (mounted) copyStatus = "copied";
    } catch {
      if (mounted) copyStatus = "copyFailed";
    }
  }
</script>

<!-- Connecting an agent, inline under the greeting: the agents' marks, the
     instruction itself and one click to copy it for Claude Code. -->
{#snippet connectAgent()}<div
    data-home-connect
    class="flex w-full flex-col gap-2.5 rounded-2xl bg-card p-3 text-left shadow-edge"
  >
    <div class="flex items-center gap-2.5">
      <span class="flex shrink-0 items-center -space-x-1.5"
        >{#each ["claude", "codex", "gemini"] as via (via)}<Avatar
            subject={{ kind: "agent", via }}
            size="xs"
            tint
            class="rounded-full ring-2 ring-card"
          />{/each}</span
      >
      <b class="min-w-0 flex-1 truncate font-medium">{text("setup")}</b>
      <Button size="sm" class="shrink-0" onclick={copy}
        >{#if copyStatus === "copied"}<Icon icon="check" size={14} />{/if}<span
          class="max-md:hidden"
          >{text(copyStatus === "copied" ? "copied" : "deskCopyAgent")}</span
        ><span class="md:hidden"
          >{text(copyStatus === "copied" ? "copied" : "copy")}</span
        ></Button
      >
    </div>
    <code
      class="block rounded-control bg-muted px-3 py-2 font-mono text-xs leading-5 break-words text-foreground select-all"
      >{setup}</code
    >{#if !copyStatus}<p class="m-0 text-xs text-muted-foreground">
        {text("deskConnectHelp")}
      </p>{:else}<p
        role={copyStatus === "copyFailed" ? "alert" : "status"}
        class={[
          "m-0 text-xs",
          copyStatus === "copyFailed"
            ? "text-destructive-text"
            : "text-muted-foreground",
        ]}
      >
        {text(copyStatus === "copyFailed" ? "copyFailed" : "deskCopied")}
      </p>{/if}
  </div>{/snippet}

<svelte:head
  >{#if !away}<title>{tabTitle("", waiting, installed.current)}</title
    >{/if}</svelte:head
>
{#if mobile.current && ((!personal.state.current.me && !personal.state.current.error) || threadsLoading)}
  <!-- A phone while your account loads, and on Threads until the list's first page too: the search, rows and + where
       the home draws them (Gimenes msg 3437). The one skeleton of a load: the list draws no second one (msg 4121). -->
  <HomeSkeleton label={text("loading")} {lang} chats />
{:else if mobile.current && personal.state.current.me && roomRows(personal.facts.current, "all").length}
  <!-- A phone: the home is the list of conversations, like a chat app (Gimenes #3800).
       Someone with no conversation yet gets the desk below, with its way in.
       Like WhatsApp's chats screen: its own bar ("Conversas" / "Chats" and you; no inbox, Gimenes #4144),
       a search field and the list the foot bar picks (PhoneTabs). The bar's + makes a room or a message.
       The shell hides the app's phone bar and the DM list under this layout. -->
  <main
    data-view="home"
    data-home-layout="chats"
    data-home-tab={smartTab}
    class={[
      "min-h-full bg-background px-2 font-sans text-base leading-6 text-foreground",
      // The last row scrolls clear of the floating +.
      smartTab
        ? "pb-[calc(9rem+env(safe-area-inset-bottom))]"
        : "pb-[calc(8rem+env(safe-area-inset-bottom))]",
    ]}
  >
    <!-- Only search on top (Gimenes, df22340d msg 3388): no title (the foot bar names the list; the h1 stays for
      screen readers), no buttons. + is the floating button at the bottom right, you are the foot bar's last item
      (PhoneTabs), and "Salas da empresa" is a row of the announcements under the search. -->
    <header data-home-bar class={HOME_BAR}>
      <h1 class="sr-only">
        {smartTab
          ? appText(
              smartTab === "threads"
                ? "Inbox"
                : smartTab === "dms"
                  ? "DMs"
                  : "Salas",
            )
          : text("chatsTitle")}
      </h1>
      {#if search}<HomeSearch {search} {lang} {away} />{:else}<button
          type="button"
          data-home-search
          class={[
            HOME_SEARCH,
            "cursor-pointer outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring",
          ]}
          onclick={() => onsearch()}
          ><Icon icon="search-md" class="size-5 shrink-0" /><span
            class="min-w-0 truncate">{text("searchPlaceholder")}</span
          ></button
        >{/if}
      <!-- The pills are in the sticky bar: they stay on top with the search while the list scrolls (Gimenes,
        df22340d msg 4928). -->
      {#if listShown === "foryou"}<ListPills
          pills={threadsPills}
          active={threadsPill}
          onpick={(pill) => {
            threadsPill = pill;
            pillMemory.saveInbox(pill);
          }}
          label={appText("Lista da barra lateral")}
          class={found ? "hidden" : "-mx-4 mt-1 px-4"}
        />{/if}
    </header>
    <!-- The announcements (the phone's user center, Gimenes step 4): the desktop sidebar's rows, in its order, under
      the search, then "Salas da empresa" (rooms open to your company: the old 2×2 button of the top bar). Room invites
      and message requests are cards with their two answers. Each notice goes when it is done; inside a room only
      their count shows, on ← (RoomHeader). This list draws only on a phone. -->
    {#if centerCount || companyCards.length || companyShown}<div
        hidden={found}
        class="mb-2 px-2"
      >
        <UserCenter phone
          ><UpdateRow
            show={!!personal.state.current.updateAvailable}
            {lang}
          /><InstallCard owner={pwa} {lang} row /><NotifyOffer
            owner={pwa}
            {lang}
            row
          /><Requests
            center
            cards
            variant="list"
            limit={CARDS}
            company={companyCards}
            {oncompany}
            invites={personal.state.current.me.invites ?? []}
            requests={personal.state.current.me.requests}
            {lang}
            {onjoin}
            {onanswer}
          />{#if companyShown}<CompanyRooms
              phone
              row
              rooms={$company ?? []}
              orgs={$orgs?.list ?? []}
              orgsState={$orgs?.state ?? "fresh"}
              {lang}
              onjoin={oncompany}
              onopenorg={onorg}
              onopen={oncompanyopen}
              onclose={oncompanyclose}
            />{/if}<!-- No "N precisam de você · Abrir Inbox" here: the foot bar's Inbox tab carries that number and opens
              the Inbox (Gimenes, df22340d msg 3484). The computer's sidebar keeps it (AppShell). --></UserCenter
        >
      </div>{/if}
    <!-- New, as WhatsApp's floating button: a DM, a group, a room (Gui #4572) or an announcement, in the same sheet as
      the old top bar's +. 56px at the bottom right, over the foot bar and the safe area; you (the profile) are the
      bar's last item under it. With no foot bar, your face sits under it instead. -->
    <div
      data-home-fab
      class={[HOME_FAB, smartTab ? HOME_FAB_OVER_TABS : HOME_FAB_ALONE]}
    >
      <NewMessage
        me={personal.state.current.me}
        {lang}
        sheet
        {onconnect}
        {ondismiss}
        {ongroup}
        onbroadcast={openBroadcastComposer}
        onthread={() => openNewThread({ mode: "inbox" })}
        onroom={(trigger) => {
          if (trigger?.isConnected) onnew(trigger);
          else onnew();
        }}
        >{#snippet trigger({ props })}<Button
            {...props}
            data-home-new
            aria-label={text("newMessage")}
            class={HOME_FAB_BUTTON}><Icon icon="plus" class="size-6" /></Button
          >{/snippet}</NewMessage
      >{#if !smartTab}<AccountRow
          me={personal.state.current.me}
          row={false}
        />{/if}
    </div>
    {#if search && found}<HomeSearchResults
        {search}
        me={personal.state.current.me}
        facts={personal.facts.current}
        now={personal.state.current.now}
        {lang}
        {ago}
        onmenu={onroommenu}
        mentioned={mentionRooms}
      />{/if}
    {#if listShown === "all"}<ChatList
        hidden={found}
        kind={smartTab === "dms"
          ? "dms"
          : smartTab === "rooms"
            ? "rooms"
            : "all"}
        me={personal.state.current.me}
        facts={personal.facts.current}
        now={personal.state.current.now}
        {lang}
        {ago}
        {onnavigate}
        onmenu={onroommenu}
        mentioned={mentionRooms}
      />{:else}<nav
        hidden={found}
        data-home-inbox-list={listShown}
        aria-label={appText("Pra você")}
        class="w-full px-2"
      >
        <!-- The phone's Inbox (Escada, Gui 2026-12-27): "chat" pinned over the threads for you, as in the approved demo. -->
        <!-- ChatPinned pulls itself out to a sidebar's edges (-mx-4 on a phone): px-4 lines it up with the rows. -->
        {#if oninbox}<div class="px-4">
            <ChatPinned
              me={personal.state.current.me}
              facts={personal.facts.current}
              selected={false}
              {lang}
              now={personal.state.current.now}
              onopen={oninbox}
            />
          </div>{/if}
        <ThreadInbox
          rows={threadRows}
          me={personal.state.current.me.email}
          loading={!$inboxView?.loaded && !$inboxView?.error}
          holding={$inboxView?.phase === "loading"}
          t={appText}
          {ago}
          name={(email) => email.split("@")[0] ?? email}
          avatarVersion={(email) =>
            personVersion(personal.state.current.me ?? null, email)}
          roomIcon={roomIconById(personal.state.current.me)}
          {lang}
          onopen={(row) => onnavigate(inboxTarget(row))}
          {...inboxFoot(inbox, $inboxView)}
          empty={threadsPill === "unread"
            ? appText("Nada novo agora.")
            : threadsPill === "waiting"
              ? appText("Nada esperando você agora.")
              : threadsPill === "open"
                ? appText("Nenhuma thread aberta.")
                : appText("Nada pra você agora.")}
          filter={inboxFilter(threadsPill)}
          menuOwner={inbox}
        />
      </nav>{/if}
  </main>
{:else}
  <!-- The desk home: the agent's cube, one sentence on what waits on you, the
       way in (first room, connect your agent), and what waits as a hand of cards at the foot of the screen
       (scrolling deals them into a grid). Your rooms follow the cards. -->
  <main
    bind:this={home}
    data-view="home"
    data-home-layout="desk"
    data-home-dealt={dealt ? "" : undefined}
    class="relative min-h-full overflow-x-clip bg-background font-sans text-sm leading-6 text-foreground"
  >
    <!-- The first screen: everything down to the fan, which peeks at its foot. -->
    <div
      class={[
        "flex flex-col items-center px-4 pt-4 md:px-8",
        waits.length &&
          "min-h-[calc(100dvh-3.5rem)] md:min-h-[calc(100dvh-1rem)]",
      ]}
    >
      <div class="w-full max-w-xl">
        <div class="md:hidden"><NotifyOffer owner={pwa} {lang} /></div>
        <InstallCard owner={pwa} {lang} compact />
      </div>
      <section class="mt-[10vh] flex flex-col items-center max-md:mt-4">
        <canvas
          bind:this={cube}
          width="512"
          height="512"
          aria-hidden="true"
          class="size-[200px] max-md:size-[112px]"
        ></canvas>
        {#if personal.state.current.me}{@const first =
            personal.state.current.me.name?.split(" ")[0]}<Heading
            level={1}
            class="m-0 mt-1 text-center text-4xl font-medium tracking-tight text-balance tabular-nums max-md:text-[28px] max-md:leading-9"
            >{#if waits.length}{headline}{:else}<!-- Nothing waits: a greeting, and that nothing waits. -->
              <span class="block"
                >{first
                  ? text("deskHello", { name: first })
                  : text("deskHelloAnon")}</span
              ><span class="block text-muted-foreground"
                >{text("deskNone")}</span
              >{/if}</Heading
          >{:else if personal.state.current.error}<Heading
            level={1}
            class="m-0 mt-1 text-center text-3xl font-medium tracking-tight text-balance"
            >{text("deskLoadFailed")}</Heading
          >
          <!-- A known issue gets its sentence; a raw server code stays out of the way. -->
          {#if homeIssueKnown(lang, personal.state.current.error)}<p
              class="m-0 mt-2 text-muted-foreground"
              role="alert"
            >
              {homeIssueKnown(lang, personal.state.current.error)}
            </p>{/if}
          <Button
            class="mt-5"
            variant="outline"
            disabled={personal.state.current.loading}
            aria-busy={personal.state.current.loading || undefined}
            onclick={(event) => {
              if (event.currentTarget.isConnected) void personal.refresh();
            }}
            >{#if personal.state.current.loading}<Spinner
                size="xs"
              />{/if}{text("retry")}</Button
          >{:else}<HomeSkeleton label={text("loading")} {lang} />{/if}
      </section>
      {#if personal.state.current.me}{@const me = personal.state.current.me}
        <div
          data-home-actions
          class="relative z-30 mt-7 flex w-full max-w-[640px] flex-col items-center gap-3"
        >
          {#if !me.books.length}<!-- No rooms yet: one clear way in. -->
            <div
              data-home-first-room
              class="flex flex-col items-center gap-3 text-center"
            >
              <Button
                size="lg"
                class="rounded-full px-6"
                onclick={(event) => {
                  if (event.currentTarget.isConnected)
                    onnew(event.currentTarget);
                }}>{text("deskFirstRoom")}</Button
              >
              <p class="m-0 max-w-sm text-balance text-muted-foreground">
                {text("deskFirstRoomHelp")}
              </p>
            </div>{/if}
          {#if personal.state.current.agents && !personal.state.current.agents.agents.length}{@render connectAgent()}{/if}
          {#if personal.state.current.loading}<p
              role="status"
              class="m-0 text-xs text-muted-foreground"
            >
              {text("refreshing")}
            </p>{/if}
          {#if personal.state.current.error}<p
              role="alert"
              class="m-0 text-xs break-words text-destructive-text"
            >
              {homeIssue(
                lang,
                personal.state.current.error,
                "Não deu para atualizar.",
              )}
              <button
                type="button"
                class="cursor-pointer p-0 text-foreground underline underline-offset-4"
                onclick={() => void personal.refresh()}>{text("retry")}</button
              >
            </p>{/if}
        </div>
        {#if gridRooms.length}<nav
            aria-label={text("allRooms")}
            data-home-rooms
            class="mt-6 grid w-full max-w-[400px] grid-cols-4 gap-x-2 gap-y-4 md:hidden"
          >
            {#each gridShown as room (room.id)}<RoomTile
                {room}
                {lang}
                size="xl"
                now={personal.state.current.now}
                news={roomRow(personal.facts.current, room.id)?.news ?? null}
                waiting={roomRow(personal.facts.current, room.id)?.red ?? 0}
                {onnavigate}
                onmenu={onroommenu}
              />{/each}
            {#if gridRooms.length > GRID}<button
                type="button"
                data-home-rooms-more
                class="flex min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-control border-0 bg-transparent p-1 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onclick={() => onsearch()}
                ><span
                  class="flex size-16 items-center justify-center rounded-[1.125rem] bg-muted text-muted-foreground"
                  ><Icon icon="dots-grid" size={24} /></span
                ><span class="w-full truncate text-center text-xs leading-4"
                  >{text("allRooms")}</span
                ></button
              >{/if}
          </nav>{/if}
        <!-- At the foot of the first screen: the fan peeks above the fold. -->
        <div class="min-h-6 flex-1 max-md:max-h-16" aria-hidden="true"></div>
        {#if waits.length > 1 && filters.length > 1}<div
            bind:this={filterBar}
            role="group"
            aria-label={text("deskWaits")}
            data-home-filters
            class="relative z-30 mb-4 flex max-w-full flex-wrap justify-center gap-1.5 px-1 py-1"
          >
            {#each filters as option (option.kind)}<Button
                size="sm"
                variant={filter === option.kind ? "default" : "outline"}
                aria-pressed={filter === option.kind}
                class="shrink-0 rounded-full"
                onclick={() => void pick(option.kind)}
                >{option.label}<span
                  class={[
                    "tabular-nums",
                    filter !== option.kind &&
                      (option.kind === "claude"
                        ? "text-destructive-text"
                        : "text-muted-foreground"),
                  ]}>{option.count}</span
                ></Button
              >{/each}
          </div>{/if}
        {#if waits.length}<nav
            bind:this={hand}
            aria-label={text("deskWaits")}
            data-home-hand
            class={dealt
              ? "grid min-h-[calc(100dvh-5rem)] w-full max-w-[1120px] content-start grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-4 max-md:grid-cols-1 max-md:gap-3"
              : "relative -mb-[148px] h-[380px] w-full shrink-0 max-md:-mb-[40px] max-md:h-[300px]"}
          >
            {#each shown as wait, i (wait.book_id + ":" + wait.ref)}{@const room =
                me.books.find((book) => book.id === wait.book_id)}{@const dm =
                dmEntry(me, wait.book_id)}{@const task =
                wait.ref.startsWith("t")}{@const front =
                i === 0}{@const reachable =
                dealt || inFan(i, shown.length, phone.current)}<a
                href={targetHref(waitTarget(wait))}
                data-home-card={wait.ref}
                data-wait-kind={claudeWait(wait)
                  ? "claude"
                  : task
                    ? "review"
                    : "ask"}
                tabindex={reachable ? 0 : -1}
                aria-hidden={reachable ? undefined : "true"}
                class={[
                  "group/card flex flex-col gap-2 overflow-hidden rounded-[22px] bg-card px-[18px] py-4 text-foreground no-underline shadow-[0_0_0_1px_var(--vb-hairline),0_1px_2px_rgb(0_0_0/.04),0_-6px_28px_-12px_rgb(0_0_0/.18)] outline-none transition-shadow duration-150 focus-visible:ring-2 focus-visible:ring-ring",
                  dealt
                    ? "relative min-h-[176px] max-md:min-h-0 hover:shadow-[0_0_0_1px_var(--vb-input),0_8px_24px_-8px_rgb(0_0_0/.25)]"
                    : [
                        "absolute top-0 right-0 left-0 mx-auto h-[320px] w-[340px] origin-bottom max-md:h-[210px] max-md:w-[min(340px,calc(100%-16px))]",
                        fanClasses(i, shown.length),
                      ],
                ]}
                onclick={(event) => {
                  if (
                    event.ctrlKey ||
                    event.metaKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  if (event.currentTarget.isConnected)
                    onnavigate(waitTarget(wait));
                }}
                ><span
                  class={[
                    "flex flex-col gap-2 transition-opacity duration-200",
                    !dealt && !front && "opacity-35",
                  ]}
                  ><span
                    class="flex min-w-0 items-center gap-2 text-xs leading-5 text-muted-foreground"
                    >{#if dm}<Avatar
                        subject={{
                          kind: "person",
                          email: dm.email,
                          version: dm.version,
                        }}
                        size="xs"
                        class="size-6"
                      />{:else}<Avatar
                        subject={{
                          kind: "room",
                          title: wait.room,
                          picture: room && roomIcon(room),
                        }}
                        size="xs"
                      />{/if}<span class="min-w-0 truncate"
                      >{roomLabel(me, wait.book_id, wait.room, lang)}{wait.topic
                        ? ` › ${wait.topic}`
                        : ""}</span
                    ></span
                  ><span
                    class="flex min-w-0 items-center gap-2 text-xs leading-5 text-muted-foreground"
                    >{#if task}<Icon icon="check" size={14} /><span
                        class="min-w-0 flex-1 truncate">{text("deskTask")}</span
                      >{:else if claudeWait(wait)}<Avatar
                        subject={{ kind: "agent" }}
                        size="2xs"
                        class="text-[10px]"
                      /><span
                        class="min-w-0 flex-1 truncate font-medium text-destructive-text"
                        >{who(wait)} · {text("needsYou")}</span
                      >{:else if wait.author === "ai"}<Avatar
                        subject={{ kind: "chat" }}
                        size="2xs"
                        class="text-[10px]"
                      /><span class="min-w-0 flex-1 truncate">{who(wait)}</span
                      >{:else}<Avatar
                        subject={{
                          kind: "person",
                          email: wait.author,
                          version: personVersion(me, wait.author),
                        }}
                        size="2xs"
                      /><span class="min-w-0 flex-1 truncate">{who(wait)}</span
                      >{/if}<span class="shrink-0 tabular-nums"
                      >{ago(wait.ts)}</span
                    ></span
                  ><b
                    class="line-clamp-4 text-[17px] leading-[1.3] font-medium tracking-[-0.01em] break-words"
                    >{homeWaitText(wait, lang)}</b
                  ></span
                ></a
              >{/each}
          </nav>{/if}
      {/if}
    </div>
    <div class="h-16" aria-hidden="true"></div>
  </main>
{/if}
