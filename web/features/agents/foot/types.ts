import type { Snippet } from "svelte";
import type { RoomAgentSession } from "../room";
import type { FootQueue } from "./describe";

/** Your agents in a room, as the room's controller gives them to the frame (room-scope/controller.ts). */
export type RoomAgents = {
  owner: RoomAgentSession;
  onopen(): void;
  lang?: "pt" | "en";
  queue?: FootQueue;
  origin?: string;
};
export type AgentFootProps = RoomAgents & {
  origin: string;
  ago?: (ts: number) => string;
  /** The wizard is a bottom drawer on a phone. */
  phone?: boolean;
  /** Inside "Seus agents" of the smart Inbox: the list with no title of its own. */
  inline?: boolean;
  /** The smart Inbox: one row that opens "Seus agents" (SmartAgents), in place of the list. */
  onsummary?: () => void;
  /** Equipe, under your name: only a quiet "Adicionar agent" row that opens the wizard. Your agents are marks on your
   *  row, and their switches stay in "Seus agents" at the foot of the sidebar (Pamela, mock v3). */
  connect?: boolean;
  /** The phone's top bar: your agents' marks; a tap opens them in a sheet, or the dialog when you have none. */
  faces?: boolean;
  /** With `connect`: your agents with their switches here, open (Equipe: a click on your row, Pamela, mock v4). A
   *  popover anchored to `anchor`, a bottom sheet on a phone. The same rows and switches as the sidebar's foot. */
  mine?: boolean;
  anchor?: HTMLElement | null;
  /** The room's title, for the sub-line ("#sala · só muda aqui"). */
  room?: string;
  /** The wizard's foot: "Fila e status" (AgentQueue), when the room has one. */
  queuePanel?: Snippet;
};
