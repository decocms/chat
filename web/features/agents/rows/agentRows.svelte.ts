import { agentAvatarUrl } from "../../../../shared/avatar";
import type { AgentsResult } from "../../../../shared/schemas";
import {
  agentLive,
  agentRoom,
  provideAgentRoom,
} from "../../profile/agentLive";
import type { RoomAgentSession, RoomAgentState } from "../room";
import { createRowCommands } from "./commands.svelte";
import { computerName, describeAgent, rowText, stoppedIn } from "./describe";
import { myAgents, myRows, mySandboxes, type MyAgent } from "./list";
import { createRemovals } from "./removals.svelte";

export type AgentRowsProps = {
  owner: RoomAgentSession;
  data: AgentsResult;
  lang?: "pt" | "en";
  /** The name of the agent just added in the wizard. */
  fresh?: string | null;
  /** A phone: a status about the computer names it. */
  phone?: boolean;
  /** "há 3 h": when an agent's offline computer was last seen. */
  ago?: (ts: number) => string;
  /** "Tentar de novo": turn the agent off and on again (a new launch). */
  onretry?: (agent: string) => void;
  /** The pencil of your agent: open the agent dialog (AgentAddWizard `edit`) for this agent id. */
  onedit: (id: string) => void;
};

/** Your agents in this room: which rows there are, what each one shows, and what you do to them. */
export function createAgentRows(
  props: () => AgentRowsProps,
  view: () => RoomAgentState,
) {
  const owner = () => props().owner,
    lang = () => props().lang ?? "pt",
    ago = (ts: number) => props().ago?.(ts) ?? "";
  /** The room's clock (it ticks every 10 s): the opening stages' time limits read it. */
  const now = $derived(view().now);
  /** The agents that stopped at a question, from the room (chat/stopped.ts). */
  const stopped = $derived(stoppedIn(view().room, now));
  const rows = $derived(myRows(props().data, owner().account));
  const removals = createRemovals(
    () => props().data.removing,
    (why, { name, machine_name }) =>
      rowText(lang(), why === "late" ? "removeLate" : "removeOffline", {
        name,
        machine: computerName(lang(), machine_name),
      }),
  );
  const commands = createRowCommands(owner, (key) => rowText(lang(), key), {
    edit: (id) => props().onedit(id),
    retry: (id) => props().onretry?.(id),
    remove: removals.clearNotice,
  });
  // Its card reads the room's own roster (RoomScene). In the smart Inbox there is no room around it: this list's.
  const room =
    agentRoom() ??
    provideAgentRoom({
      live: (email, agent) =>
        agentLive(
          { presence: props().data, me: owner().account, now },
          email,
          agent,
        ),
      get me() {
        return owner().account;
      },
      toggle: (agent, on) => commands.deliver({ agent }, on),
      ago,
    });
  return {
    commands,
    get agents() {
      return myAgents(props().data, rows);
    },
    get sandboxes() {
      return mySandboxes(props().data, rows);
    },
    /** The ones you removed that still close. One that is in the list again is not among them. */
    get closing() {
      const { mine } = props().data;
      return removals.rows.filter(
        (row) => !mine?.some((agent) => agent.id === row.id),
      );
    },
    isLeaving: removals.isLeaving,
    get notice() {
      return removals.notice;
    },
    describe: (agent: MyAgent) =>
      describeAgent(agent, {
        lang: lang(),
        data: props().data,
        rows,
        account: owner().account,
        now,
        stopped,
        phone: props().phone ?? false,
        ago: props().ago,
        busy: (name) => !!room.live(owner().account, name)?.task,
      }),
    picture: ({ id, avatar }: MyAgent) =>
      avatar ? agentAvatarUrl(owner().roomId, id, avatar) : undefined,
  };
}
