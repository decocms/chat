<script lang="ts">
  import { channelBotId } from "../../../shared/channelBot";
  import AgentCard from "./AgentCard.svelte";
  import { agentRoom, type AgentLive } from "./agentLive";
  import CardAction from "./CardAction.svelte";
  import CardPopover from "./CardPopover.svelte";
  import type { CardSubject } from "./cardPopover";
  import { profileText, type ProfileLang } from "./copy";

  /** An agent's card in the drawer or the popover, with what you can do with the agent in this room. */
  let {
    subject,
    agent,
    live,
    lang,
    sheet,
    onleave,
  }: {
    subject: CardSubject;
    agent: NonNullable<CardSubject["agent"]>;
    live: AgentLive | null;
    lang: ProfileLang;
    sheet: boolean;
    /** Closes the card before it takes you elsewhere. */
    onleave: () => void;
  } = $props();
  const room = agentRoom();
  // A channel bot's card has "Gerenciar" where a person's has "Mandar mensagem": any member may manage a bot.
  const botId = $derived(channelBotId(subject.email));
  const mine = $derived(!!live?.id && subject.email === room?.me);
  function open(msg: number, thread: string) {
    onleave();
    room?.open?.(msg, thread);
  }
  function toggle(on: boolean) {
    if (live?.id) room?.toggle?.(live.id, on);
  }
  function dm(person: string) {
    // Their card is over this one: both close.
    onleave();
    subject.ondm?.(person);
  }
  function manage() {
    onleave();
    if (botId) room?.manageBot?.(botId);
  }
</script>

<AgentCard
  owner={subject.email}
  name={agent.name}
  picture={subject.picture}
  botInfo={subject.botInfo}
  kind={agent.kind}
  {live}
  {lang}
  {sheet}
  ago={room?.ago}
  onopen={room?.open ? open : undefined}
  ontoggle={room?.toggle && mine ? toggle : undefined}
  >{#snippet ownerTrigger(face)}<CardPopover
      email={subject.email}
      {lang}
      ondm={subject.ondm ? dm : undefined}
      class="inline-flex rounded-full focus-visible:outline-2 focus-visible:outline-ring"
      >{@render face()}</CardPopover
    >{/snippet}</AgentCard
>{#if botId && room?.manageBot}<CardAction
    {sheet}
    data-card-manage={botId}
    text={profileText(lang, "manageBot")}
    onclick={manage}
  />{/if}
