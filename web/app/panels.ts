import type { Bridge, Wait } from "./types";
import type { RequestRoomCommand } from "./roomConnection";
import type { SendRoomCommand } from "../../shared/commands";
import type { Attachment, Room } from "./roomStore";
import type { RosterAgent } from "../../shared/schemas";
export type { Task, Epic, Reminder, Decision } from "./roomStore";
export type RoomFile = Attachment;
export type PanelRoom = Pick<
  Room,
  | "id"
  | "me"
  | "members"
  | "epics"
  | "roomTasks"
  | "files"
  | "filesN"
  | "decisions"
  | "reminders"
  | "pins"
  | "book"
>;
export type PanelBridge = Bridge & {
  name: (email: string) => string;
  avatarVersion: (email: string) => number | null | undefined;
  locale?: string;
};
export type Send = SendRoomCommand;
export type PanelProps = {
  room: PanelRoom;
  thread: string;
  vb: PanelBridge;
  send: Send;
  request: RequestRoomCommand;
  waits?: Wait[];
  /** The room's agents (its roster), for a task's owner. */
  agents?: readonly RosterAgent[];
  onopen?: (epic: string) => void;
  /** Go to a message of this room in its thread (a decision's source). */
  onjump?: (id: number) => void;
  /** Put a prompt for your Claude in this thread's composer (an empty tab's "Ask your Claude"). */
  ask?: (prompt: string) => void;
  /** Add files to this thread's composer, as the clip does. */
  attach?: (files: readonly File[]) => void;
};
export const escapeHtml = (text: string) =>
  String(text ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export const fileKind = (f: RoomFile) =>
  f.type.startsWith("image/")
    ? "img"
    : f.type.startsWith("audio/")
      ? "audio"
      : f.type === "text/html"
        ? "html"
        : f.type === "application/pdf"
          ? "pdf"
          : /\.md$/i.test(f.name) || f.type === "text/markdown"
            ? "md"
            : f.type === "text/plain" || f.type === "text/csv"
              ? "txt"
              : "other";
export const kb = (n: number) =>
  n > 1e6
    ? `${(n / 1e6).toFixed(1)} MB`
    : `${Math.max(1, Math.round(n / 1e3))} KB`;
