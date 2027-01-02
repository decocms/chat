import type { HomeBridge } from "../../home/types";
import type { BrowserApplicationServices } from "../browser";
import type { ApplicationInbox } from "../inbox";

/** What the home (and its floating +, and the archive) gets from the app. One object for the life of the frame: what
 *  changes is read from `now` when it is drawn. */
export function createHomeBridge(
  services: BrowserApplicationServices,
  inbox: ApplicationInbox,
  current: () => boolean,
  ago: (ts: number) => string,
  openInbox: () => void,
  now: Required<Pick<HomeBridge, "pill" | "pills" | "away">> &
    Pick<HomeBridge, "smartTab">,
): HomeBridge {
  const { navigation, actions } = services,
    { callbacks } = navigation;
  /** Nothing opens from a page that is gone. */
  const here =
    <A extends unknown[]>(run: (...args: A) => void) =>
    (...args: A) => {
      if (current()) run(...args);
    };
  return {
    pwa: services.pwa,
    personal: services.personal,
    rooms: services.rooms,
    profile: services.account,
    creator: navigation.creator,
    lang: services.language,
    ago,
    onnavigate: here((target) => actions.navigate(target)),
    onhome: here(() => actions.home()),
    onarchived: here(() => actions.archived()),
    onnew: here((trigger) => navigation.openCreate(trigger)),
    onroommenu: here((id, trigger, point) =>
      navigation.openMenu(id, trigger, point),
    ),
    inbox,
    get smartTab() {
      return now.smartTab;
    },
    get pill() {
      return now.pill;
    },
    pills: now.pills,
    oninbox: openInbox,
    get away() {
      return now.away;
    },
    onsearch: here(() => navigation.openSearch()),
    search: navigation.search,
    onjoin: callbacks.answerInvite,
    onanswer: callbacks.answerRequest,
    onconnect: callbacks.connect,
    ondismiss: callbacks.dismiss,
    ongroup: callbacks.group,
    company: navigation.company,
    orgs: navigation.orgs,
    onorg: navigation.openOrg,
    oncompany: navigation.joinCompany,
    oncompanyopen: navigation.openCompany,
    oncompanyclose: navigation.closeCompany,
  };
}
