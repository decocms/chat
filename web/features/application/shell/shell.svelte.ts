import { MediaQuery } from "svelte/reactivity";
import { badge } from "../../../../shared/state/select";
import type { Room } from "../../../../shared/room";
import { MOBILE_QUERY } from "../../../lib/breakpoints";
import { listRoom, type ApplicationRoute } from "../../app-navigation/router";
import { createAppBadge } from "../../notifications/appBadge";
import { createOnboardingApi } from "../../onboarding/api";
import { createOnboardingSession } from "../../onboarding/session";
import { tour } from "../../onboarding/tour";
import { PillsPlace } from "../../list-pills/place.svelte";
import { rowAgo } from "../../room-sidebar/inbox";
import type { BrowserApplicationServices } from "../browser";
import {
  BACK_AT_LIST_MS,
  createApplicationInbox,
  type InboxSnapshot,
} from "../inbox";
import type { ApplicationShellEffects, ApplicationTheme } from "../shellTypes";
import type { ApplicationState } from "../types";
import { ShellAccount } from "./account.svelte";
import { PillCounts } from "./counts.svelte";
import { SmartDesk } from "./desk.svelte";
import { holdPages } from "./holdPages.svelte";
import { createHomeBridge } from "./homeBridge";
import { KeptHome } from "./keptHome.svelte";
import { createPages } from "./pages";
import { PhoneNav } from "./phoneNav.svelte";
import { inHomeFrame, ShellPlace } from "./place.svelte";
import { SmartRoom } from "./smartRoom.svelte";
import { Welcome, WelcomeOffer } from "./welcome.svelte";

/** What the component reads from the sessions for the frame, each again when it changes. */
type Now = {
  app: () => ApplicationState;
  /** The room that is open. */
  room: () => Room | null;
  inbox: () => Pick<InboxSnapshot, "binding" | "threads">;
  /** The phone's floating bar. */
  pill: () => boolean;
};
const browserStorage = () => {
  try {
    return localStorage;
  } catch {
    /* Browser storage may be disabled. */
    return null;
  }
};

/**
 * The app's frame without its markup: each part owns one subject, and the frame's views (this folder) read from them.
 * Made while the component starts: the parts' effects run in the order in which the parts are made here
 * (scripts/app-shell-effects.test.ts).
 */
export class Shell {
  #active = true;
  #phone = new MediaQuery(MOBILE_QUERY);
  readonly services: BrowserApplicationServices;
  readonly effects: ApplicationShellEffects;
  readonly account: ShellAccount;
  readonly inbox: ReturnType<typeof createApplicationInbox>;
  readonly pages: ReturnType<typeof createPages>;
  readonly welcomeOffer: WelcomeOffer;
  readonly place: ShellPlace;
  readonly keptHome: KeptHome;
  readonly desk: SmartDesk;
  readonly smartRoom: SmartRoom;
  readonly welcome: Welcome;
  readonly counts: PillCounts;
  readonly phoneNav: PhoneNav;
  /** The guided onboarding lives here, not in the Home: joining a room turns the Home into the Inbox, and the dialog
   *  must stay through it. */
  readonly onboarding: ReturnType<typeof createOnboardingSession>;
  readonly home: ReturnType<typeof createHomeBridge>;
  readonly lang: "pt" | "en";
  theme = $state<ApplicationTheme>("auto");
  constructor(
    services: BrowserApplicationServices,
    effects: ApplicationShellEffects,
    setMe: (email: string) => void,
    now: Now,
  ) {
    this.services = services;
    this.effects = effects;
    this.theme = effects.theme();
    this.lang = services.language === "en" ? "en" : "pt";
    const { personal, actions, navigation } = services,
      { current } = this,
      onPhone = () => this.phone;
    const account = (this.account = new ShellAccount(
      () => personal.state.current,
    ));
    // The installed app's icon badge: the red number (the conversations unread for you, the number in the window's
    // title), live with /api/me. Before /api/me answers, the badge keeps what it had (a dot from a push while the app
    // was closed).
    const appBadge = createAppBadge(
      typeof navigator === "undefined" ? undefined : navigator,
    );
    $effect(() => setMe(account.email ?? ""));
    $effect(() => {
      if (account.signedIn) appBadge(badge(personal.facts.current, "all"));
    });
    const inbox = (this.inbox = createApplicationInbox(services));
    const pages = (this.pages = createPages(current));
    const offer = (this.welcomeOffer = new WelcomeOffer(account));
    const place = (this.place = new ShellPlace(now.app, account, onPhone));
    const kept = (this.keptHome = new KeptHome(
      place,
      onPhone,
      account.news,
      () => void pages.home.ensure(),
      () => {
        const { binding } = now.inbox();
        if (binding) inbox.refreshSoon(binding, BACK_AT_LIST_MS);
      },
    ));
    holdPages({
      place,
      account,
      pages,
      inbox,
      settings: services.account,
      inboxOpen: () => !!now.inbox().binding,
      listsInbox: () =>
        place.homeInbox ||
        place.phoneHome ||
        place.smartFramed ||
        kept.kept ||
        // The welcome's sidebar (its Boas-vindas row over the Inbox's list) on a computer: the list is read even with
        // no room yet, so it says it is empty instead of loading forever.
        (offer.on && place.kind === "home" && !this.phone),
      listsInboxOn: (route: ApplicationRoute) =>
        route.kind === "home" ||
        kept.kept ||
        (!this.phone &&
          (listRoom(route) || inHomeFrame(route, personal.state.peek().me))),
    });
    const goHome = () => actions.home();
    this.desk = new SmartDesk(
      place,
      {
        current,
        open: () => navigation.callbacks.smartInbox,
        home: goHome,
      },
      () => !this.welcome.holdsPage,
      account.news,
    );
    this.smartRoom = new SmartRoom(
      place,
      onPhone,
      account,
      now.room,
      personal.api.smartInbox,
      current,
    );
    this.welcome = new Welcome(offer, account, place, {
      current,
      home: goHome,
      inbox: this.#openSmartInbox,
    });
    this.counts = new PillCounts(
      () => personal.facts.current,
      () => now.inbox().threads,
      account,
    );
    const phoneNav = (this.phoneNav = new PhoneNav(place, onPhone, now.pill, {
      current,
      home: () => actions.upHome(),
    }));
    this.onboarding = createOnboardingSession(
      personal,
      navigation.creator,
      createOnboardingApi(),
      {
        storage: browserStorage(),
        onTour: () => tour.start(),
        navigate: this.go,
      },
    );
    this.home = createHomeBridge(
      services,
      inbox,
      current,
      this.ago,
      this.openInbox,
      {
        get smartTab() {
          return phoneNav.shown || kept.kept ? phoneNav.tab : undefined;
        },
        get pill() {
          return now.pill();
        },
        pills: new PillsPlace(now.pill),
        get away() {
          return kept.away;
        },
      },
    );
  }
  get phone() {
    return this.#phone.current;
  }
  current = () => this.#active && this.services.active();
  /** A computer's Inbox before your account answers: the list's skeleton is the only loading state
   *  (ThreadInboxSkeleton, msg 4121), no spinner in the page. */
  readonly listLoading = $derived.by(
    () =>
      this.place.homeInbox &&
      !this.phone &&
      !this.account.signedIn &&
      !this.account.failed &&
      !this.place.denied,
  );
  /** A phone's first run: the conversation alone, without the top bar, the DMs under it or the tabs. */
  readonly phoneWelcome = $derived.by(() => this.phone && this.welcome.shown);
  go = (
    target: Parameters<BrowserApplicationServices["actions"]["navigate"]>[0],
  ) => {
    if (this.current()) this.services.actions.navigate(target);
  };
  goHome = () => {
    if (this.current()) this.services.actions.home();
  };
  ago = (ts: number) => rowAgo(ts, Date.now(), this.services.t("agora"));
  #openSmartInbox = () =>
    void this.services.navigation.callbacks.smartInbox?.().catch(() => {});
  openInbox = () => {
    if (this.current()) this.#openSmartInbox();
  };
  /** The system's theme changed, or another tab chose one. */
  readTheme = () => {
    if (this.#active) this.theme = this.effects.theme();
  };
  chooseTheme = (next: ApplicationTheme) => {
    if (!this.current() || next === this.theme) return;
    this.theme = next;
    this.effects.setTheme(next);
  };
  chooseLanguage = (value: "pt" | "en") => {
    if (this.current() && value !== this.services.language)
      this.effects.setLanguage(value);
  };
  dispose = () => {
    this.#active = false;
    this.onboarding.dispose();
    this.pages.dispose();
    this.inbox.dispose();
    this.services.dispose();
  };
}
