import type { Reading } from "../../lib/cell.svelte";
import type { DecoOrg, OrgRoom } from "../../../shared/schemas";
import type { PwaService } from "../pwa/service";
import type { PersonalSession } from "./personal";
import type { RoomsSession } from "../rooms/session";
import type { HomeLanguage } from "./copy";
import type { PillsPlace } from "../list-pills/place.svelte";
import type { RoomTarget } from "./model";
import type { AccountSession } from "../account/session";
import type { NewRoomSession } from "./session";
import type { ApplicationInbox } from "../application/inbox";
import type { SearchSession } from "../app-navigation/search";
export type HomeBridge = {
  pwa: PwaService;
  personal: PersonalSession;
  rooms: RoomsSession;
  profile: AccountSession;
  creator: NewRoomSession;
  lang: HomeLanguage;
  ago: (time: number) => string;
  onnavigate: (target: RoomTarget) => void;
  onhome: () => void;
  onarchived: () => void;
  onnew: (trigger?: HTMLElement) => void;
  /** Opens a room's menu (a right-click, a long press, Shift+F10) at `point`, else under `trigger`. */
  onroommenu: (
    roomId: string,
    trigger?: HTMLElement,
    point?: { x: number; y: number },
  ) => void;
  onsearch: () => void;
  /** Search, as Cmd+K: the phone home's field searches in place with it (HomeSearch), with no dialog. */
  search?: SearchSession;
  /** The application's Inbox, held open by the page on a phone's `/`: its tabs are the list's chips. */
  inbox?: ApplicationInbox;
  /** Answers a room invite: the phone's home shows invites over its list. */
  onjoin?: (room: string, yes: boolean) => Promise<void>;
  /** Answers a message request: the phone's home shows them over its list. */
  onanswer?: (email: string, accept: boolean) => Promise<void>;
  /** The phone's `+` opens a DM: resolves with its id, or nothing when it went as a message request. */
  onconnect?: (email: string, text?: string) => Promise<string | undefined>;
  ondismiss?: (email: string) => Promise<void>;
  /** The phone's `+` opens a private group conversation with these people: resolves with its room's id. */
  ongroup?: (emails: string[]) => Promise<string>;
  /** Rooms open to your company domain that you did not join: the phone's bar opens them (2×2 grid), never in the list. */
  company?: Reading<readonly OrgRoom[]>;
  /** Your deco organizations and their main rooms (the same read), and whether this session can read them. */
  orgs?: Reading<{
    list: readonly DecoOrg[];
    state: "fresh" | "stale" | "none";
  }>;
  /** Opens an organization's main room. */
  onorg?: (main: string) => void;
  /** Joins a room open to your company and opens it. */
  oncompany?: (room: string) => Promise<void>;
  /** Reads the company's rooms again when their dialog opens, and marks what it shows as seen. */
  oncompanyopen?: () => void;
  /** Their dialog closed: nothing in it is new anymore. */
  oncompanyclose?: () => void;
  /** A phone's foot bar tab (PhoneTabs, drawn by the shell). Threads (the bar's Inbox): the threads for you, under the
   *  pinned "chat"; Salas: your rooms; DMs: your DMs and groups. No tab (no foot bar): every room, group and DM. */
  smartTab?: "threads" | "rooms" | "dms";
  /** That bar is the floating one with a drawer (the flag `phone_bar`): the drawer has the filters, the + and you, and
   *  the search opens from the bar. */
  pill?: boolean;
  /** Where the list on screen says its filters, for that drawer. */
  pills?: PillsPlace;
  /** The pinned "chat" on top of a phone's Inbox: opens the smart Inbox's room. */
  oninbox?: () => void;
  /** Another page is on screen, and the phone keeps this one under it, not drawn, so Back
   *  finds its rows, its pill and its loaded pages as they were. */
  away?: boolean;
};
