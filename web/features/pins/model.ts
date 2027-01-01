import {
  formatAppArgs,
  splitAppRef,
  type AppArgs,
} from "../../../shared/appArgs";
import type { Attachment, Pin, Room } from "../../../shared/room";
import { kb } from "../../app/panels";
import type { PinRowItem } from "./types";

export type PinAppTarget = {
  connectionId: string;
  tool: string;
  args?: AppArgs;
};
export type PinTarget =
  | {
      kind: "link";
      href: string;
      label: string;
      /** Host plus path, without scheme or trailing slash. */
      detail: string;
      /** A github.com link gets the GitHub mark; nothing is fetched from the site. */
      github: boolean;
    }
  | {
      kind: "file";
      file: Attachment;
      label: string;
      /** Type and size from the file record, e.g. "PDF · 2.1 MB". */
      detail: string;
    }
  | {
      /** An https site shown inside the room (a tunnel to someone's local dev): opens in the live window, not a tab. */
      kind: "live";
      href: string;
      label: string;
      host: string;
      /** Who pinned it (email), for "fixado por". */
      author: string;
    }
  | { kind: "file-unloaded"; id: string; label: string }
  | { kind: "app"; app: PinAppTarget; label: string }
  | {
      kind: "unavailable";
      label: string;
      reason:
        | "Link inválido"
        | "Arquivo indisponível"
        | "App indisponível"
        | "Item indisponível";
    };

/** Match Book.pinAdd's scheme normalization, retaining only browser-safe HTTP(S) links. */
export function normalizePinLink(value: string): string | null {
  const text = value.trim();
  if (!text || text.length > 2000 || /[\u0000-\u001f\u007f]/.test(text))
    return null;
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function pinAppTarget(ref: string): PinAppTarget | null {
  const { target, args } = splitAppRef(ref);
  const match = /^(?:((?:[a-f0-9]{12}|room))\/)?([\w.-]{1,100})$/.exec(target);
  if (!match || !args) return null;
  return {
    connectionId: match[1] ?? "room",
    tool: match[2]!,
    ...(Object.keys(args).length ? { args } : {}),
  };
}

/** Resolve against the current room, so removed/unknown targets remain removable without executable hrefs. */
export function resolvePin(
  pin: Pin,
  room: Pick<Room, "files" | "filesAll">,
): PinTarget {
  if (pin.kind === "link") {
    const href = normalizePinLink(pin.ref);
    if (!href)
      return {
        kind: "unavailable",
        label: pin.title || pin.ref,
        reason: "Link inválido",
      };
    const url = new URL(href);
    const host = url.hostname.replace(/^www\./, "");
    return {
      kind: "link",
      href,
      label: pin.title || host,
      detail: `${host}${url.pathname.replace(/\/+$/, "")}`,
      github: host === "github.com" || host.endsWith(".github.com"),
    };
  }
  if (pin.kind === "live") {
    const href = normalizePinLink(pin.ref);
    if (!href)
      return {
        kind: "unavailable",
        label: pin.title || pin.ref,
        reason: "Link inválido",
      };
    const host = new URL(href).host.replace(/^www\./, "");
    return {
      kind: "live",
      href,
      label: pin.title || host,
      host,
      author: pin.author ?? "",
    };
  }
  if (pin.kind === "file") {
    const file = room.files?.find((file) => file.id === pin.ref);
    return file
      ? {
          kind: "file",
          file,
          label: pin.title || file.name,
          detail: pinFileDetail(file),
        }
      : room.filesAll
        ? {
            kind: "unavailable",
            label: pin.title || pin.ref,
            reason: "Arquivo indisponível",
          }
        : { kind: "file-unloaded", id: pin.ref, label: pin.title || pin.ref };
  }
  if (pin.kind === "app") {
    const app = pinAppTarget(pin.ref);
    // Files may initially be a partial page; absence proves removal only after files.get has completed.
    const missing =
      app?.connectionId === "room" &&
      room.filesAll &&
      !room.files?.some((file) => file.name === `apps/${app.tool}.html`);
    return app && !missing
      ? { kind: "app", app, label: pin.title || app.tool }
      : {
          kind: "unavailable",
          label: pin.title || pin.ref,
          reason: "App indisponível",
        };
  }
  return {
    kind: "unavailable",
    label: pin.title || pin.ref,
    reason: "Item indisponível",
  };
}

/** "PDF · 2.1 MB": the file name's extension (or MIME subtype) and size, both already on the record. */
function pinFileDetail(file: Pick<Attachment, "name" | "type" | "size">) {
  const extension = /\.([a-z0-9]{1,8})$/i.exec(file.name)?.[1];
  const subtype = /^[\w.+-]+\/([\w-]{1,12})$/.exec(file.type)?.[1];
  const kind = (extension ?? subtype ?? "").toUpperCase();
  return [
    kind,
    Number.isFinite(file.size) && file.size >= 0 ? kb(file.size) : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Same pinned app as the one open in the apps pane (`connection` is the pane's name for it). */
export function samePinApp(
  pin: PinAppTarget,
  open: { connection: string; tool: string; args?: AppArgs } | null | undefined,
) {
  return (
    !!open &&
    open.connection === pin.connectionId &&
    open.tool === pin.tool &&
    formatAppArgs(open.args) === formatAppArgs(pin.args)
  );
}

export const pinRows = (room: Room): PinRowItem[] =>
  (room.pins ?? []).map((pin) => ({ pin, target: resolvePin(pin, room) }));

/** Is one of the pins a file that this browser does not know yet? */
export const hasUnloadedFile = (room: Room) =>
  pinRows(room).some((row) => row.target.kind === "file-unloaded");

export const pinIds = (room: Room) => (room.pins ?? []).map((pin) => pin.id);

export const pinKind = (target: PinTarget) =>
  target.kind === "file-unloaded" ? "file" : target.kind;

/** Where a click on the row goes: a new tab, or inside deco.chat. A broken target opens nothing. */
export function pinOpens(target: PinTarget) {
  if (target.kind === "unavailable") return undefined;
  return target.kind === "link" ? "tab" : "inline";
}

/** The pin that the floating window shows, while the room has it and it is live. */
export function livePin(room: Room, id: string | null) {
  const pin = id ? room.pins?.find((pin) => pin.id === id) : null;
  const target = pin ? resolvePin(pin, room) : null;
  return target?.kind === "live" ? target : null;
}

/** The name of the person who pinned it, for "fixado por". */
export const pinnedBy = (room: Room, author: string) =>
  room.names?.[author] ?? author.split("@")[0] ?? "";
