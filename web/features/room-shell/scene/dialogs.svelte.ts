/** What the room opens over itself: the invite, and your agents. */
export class RoomDialogs {
  /** The top bar's "Convidar pessoas": the invite modal, also while People is closed. */
  inviting = $state(false);
  #inviteFrom = $state<HTMLElement | null>(null);
  /** "Seus agents" (SmartAgents): opened from the agents' box, the phone bar's button, or the doc's usage card. */
  agents = $state(false);
  agentsTab = $state<"agents" | "usage">("agents");
  /** Equipe: your agents with their switches, opened from your row (a popover there, a bottom sheet on a phone). */
  self = $state(false);
  selfFrom = $state<HTMLElement | null>(null);
  /** The live pin in its window, when the phone's drawer opened it: the window stays when the drawer closes. */
  live = $state.raw<string | null>(null);
  openLive = (id: string) => void (this.live = id);
  closeLive = () => void (this.live = null);
  invite = (from: HTMLElement) => {
    this.#inviteFrom = from;
    this.inviting = true;
  };
  inviteFrom = () => this.#inviteFrom;
  openAgents = () => this.#openAgents("agents");
  openUsage = () => this.#openAgents("usage");
  #openAgents(tab: "agents" | "usage") {
    this.agentsTab = tab;
    this.agents = true;
  }
  openSelf = (from: HTMLElement) => {
    this.selfFrom = from;
    this.self = true;
  };
}
