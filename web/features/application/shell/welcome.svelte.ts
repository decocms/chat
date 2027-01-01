import { untrack } from "svelte";
import { ONBOARDING_DONE } from "../../onboarding/model";
import {
  WELCOME_DM_OPEN_KEY,
  WELCOME_DONE_KEY,
  WELCOME_FLAG_KEY,
  forcedOnboarding,
  memoryStorage,
  rowState,
  welcomeEligible,
  welcomeFlag,
  type WelcomeLive,
  type WelcomeProgress,
  type WelcomeReveal,
  type WelcomeStorage,
} from "../../welcome/model";
import {
  POLL_MS,
  WATCH_IDLE_MS,
  createWelcomeSession,
  type WelcomeSession,
} from "../../welcome/session";
import type { ShellAccount } from "./account.svelte";
import type { ShellPlace } from "./place.svelte";

/** Browser storage may be disabled: what it cannot do is skipped. */
function quietly<T>(act: () => T): T | undefined {
  try {
    return act();
  } catch {
    return undefined;
  }
}
/** `?onboarding=1` (the team's test link, and "Rever onboarding" in the guide's menu): the welcome from its start on this
 *  page, whoever you are, on a storage in memory: nothing saved is read or changed. The param leaves the URL. */
function askedForWelcome() {
  const asked = forcedOnboarding(location.href);
  if (asked.stripped !== null)
    history.replaceState(history.state, "", asked.stripped);
  return asked.forced;
}
/**
 * Whether this page has the welcome conversation (web/features/welcome), the onboarding of a new person
 * (welcomeEligible: no room yet and the old dialog not finished here; `?preview=welcome` turns it on in this browser,
 * `?preview=welcome-off` off, `?preview=welcome-reset` starts it over). A "Boas-vindas" row at the top of the Inbox's
 * sidebar opens the guide's chat in the page, in place of the old first-run dialog.
 */
export class WelcomeOffer {
  #forced = askedForWelcome();
  readonly storage: WelcomeStorage | null = this.#forced
    ? memoryStorage()
    : (quietly(() => localStorage) ?? null);
  #flags = this.#forced
    ? { on: true, off: false, reset: false }
    : welcomeFlag(location.search, this.storage);
  readonly reset = this.#flags.reset;
  #dialogDone = quietly(() => localStorage.getItem(ONBOARDING_DONE)) === "1";
  /** Kept on once it opened: the room the welcome makes (or one you join in it) must not end it. */
  #kept = $state(this.#flags.on);
  #account: ShellAccount;
  constructor(account: ShellAccount) {
    this.#account = account;
    $effect(() => {
      if (!this.on || this.#kept) return;
      this.#kept = true;
      quietly(() => this.storage?.setItem(WELCOME_FLAG_KEY, "1"));
    });
  }
  readonly on = $derived.by(
    () =>
      this.#kept ||
      welcomeEligible(this.#account.me, this.#flags, this.#dialogDone),
  );
  /** Known with the first paint that has your account (no effect): a first run draws only the conversation from the
   *  start, so the rail and the sidebar never show and then hide (Rafael, msg 394). */
  readonly first = $derived.by(
    () => this.on && (this.reset || !this.#finishedBefore()),
  );
  #finishedBefore = () =>
    !!quietly(() => this.storage?.getItem(WELCOME_DONE_KEY));
}
/** What the conversation says now (WelcomeSession `state`). */
type WelcomeNow = { progress: WelcomeProgress; live: WelcomeLive };
/**
 * The welcome conversation on this page. The first run opens clean, with only the conversation; the product comes in
 * around it as the guide talks about it (WelcomeReveal), and all of it when you skip or reach the end (Rafael, msg 349).
 */
export class Welcome {
  #offer: WelcomeOffer;
  #account: ShellAccount;
  #place: ShellPlace;
  #to: {
    now: () => WelcomeNow | undefined;
    finished: (session: WelcomeSession) => boolean;
    current: () => boolean;
    home: () => void;
    inbox: () => void;
  };
  session = $state.raw<WelcomeSession | null>(null);
  #open = $state(false);
  /** Asked for out of the home: it opens when the home comes. */
  #wanted = false;
  #told = $state<WelcomeReveal>(0);
  /** The conversation became your DM with @chat. */
  #over = $state(false);
  constructor(
    offer: WelcomeOffer,
    account: ShellAccount,
    place: ShellPlace,
    to: {
      /** What `session` says now, read again when it changes. */
      now: () => WelcomeNow | undefined;
      /** The same, asked once of a session that nobody draws yet. */
      finished: (session: WelcomeSession) => boolean;
      current: () => boolean;
      home: () => void;
      /** Opens the smart Inbox's room. */
      inbox: () => void;
    },
  ) {
    this.#offer = offer;
    this.#account = account;
    this.#place = place;
    this.#to = to;
    const { storage } = offer;
    const start = (email: string) => {
      const session = createWelcomeSession(email, storage, offer.reset);
      this.session = session;
      // The DM with @chat that the welcome became was open when the page was left: a reload opens it again.
      const left = quietly(
        () => storage?.getItem(WELCOME_DM_OPEN_KEY) === email,
      );
      if (to.finished(session) && !left) return;
      if (place.kind === "home") this.#open = true;
      else this.#wanted = true;
    };
    $effect(() => {
      const { email } = account;
      if (offer.on && email && !this.session) untrack(() => start(email));
    });
    // Whether the DM with @chat (the welcome, over) is the page now, kept for a reload.
    $effect(() => {
      const { email } = account;
      if (!this.session || !email) return;
      if (this.#dmOpen)
        quietly(() => storage?.setItem(WELCOME_DM_OPEN_KEY, email));
      else quietly(() => storage?.removeItem(WELCOME_DM_OPEN_KEY));
    });
    const follow = (home: boolean) => {
      if (home && this.#wanted) {
        this.#open = true;
        this.#wanted = false;
      } else if (!home && !this.#wanted) this.#open = false;
    };
    $effect(() => {
      const home = place.kind === "home";
      untrack(() => follow(home));
    });
    // Your agent's state for the sidebar's row too, not only while the conversation is open: read now, then every 3 s
    // with the conversation open and every 30 s with it closed, until your agent is online. A move in the app reads it
    // at once.
    $effect(() => {
      const session = this.session;
      if (!session || place.deniedNow()) return;
      const every = this.shown ? POLL_MS : WATCH_IDLE_MS;
      return untrack(() => session.watch(every));
    });
  }
  /** A phone shows the same conversation, alone (no rail or sidebar coming in), and its end opens the phone's Inbox. */
  readonly shown = $derived.by(
    () =>
      !!this.session &&
      this.#open &&
      this.#place.kind === "home" &&
      this.#account.signedIn,
  );
  #finished = $derived.by(() => !!this.#to.now()?.progress.finished);
  #dmOpen = $derived.by(() => this.shown && this.#finished);
  /** What the sidebar's row says. */
  readonly row = $derived.by(() => {
    const now = this.#to.now();
    if (!now) return "connect";
    const finished = this.shown ? this.#over : now.progress.finished;
    return rowState({ ...now.progress, finished }, now.live);
  });
  /** The welcome ended as your DM with @chat, open now: the pinned "chat" (ChatPinned) is its row. */
  readonly dmHere = $derived.by(() => this.shown && this.row === "dm");
  /** The first run: only the conversation, then the rail (your rooms), then the header; at the end (or Pular) the
   *  sidebar slides in with the conversation as its "Boas-vindas" row, and the product is as usual ("all"). */
  readonly firstRun = $derived.by(
    () => this.#offer.first && this.#place.kind === "home" && !this.#finished,
  );
  /** A first run that just ended here (Pular, or the end) still follows the conversation: the sidebar comes in after
   *  the guide answered, not on the click (revealOf). */
  readonly reveal = $derived.by<WelcomeReveal>(() => {
    if (this.firstRun) return this.shown ? this.#told : 0;
    const follows = this.shown && (this.#offer.first || !this.#finished);
    return follows ? this.#told : "all";
  });
  /** The conversation takes the home's page, or will in a moment. */
  readonly holdsPage = $derived.by(() => this.shown || this.firstRun);
  /** WelcomeChat says how much of the product shows around it. */
  tell = (next: WelcomeReveal) => {
    this.#told = next;
  };
  /** WelcomeChat says when it is your DM: after its last line, not on the click. */
  end = (next: boolean) => {
    this.#over = next;
  };
  /** The sidebar's row. Online before the end: it is the Inbox's. After the end it is your DM with @chat: it opens the
   *  conversation. */
  openRow = () => {
    if (!this.#to.current()) return;
    if (this.#to.now()?.live.online && !this.#finished) this.toInbox();
    else if (this.#place.kind === "home") this.#open = true;
    else {
      this.#wanted = true;
      this.#to.home();
    }
  };
  toInbox = () => {
    this.#open = false;
    this.#to.inbox();
  };
}
