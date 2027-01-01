<script lang="ts">
  import CompanyRooms from "../cards/CompanyRooms.svelte";
  import HowList from "../cards/HowList.svelte";
  import LaterButton from "../cards/LaterButton.svelte";
  import MachineCard from "../cards/MachineCard.svelte";
  import NewRoomCard from "../cards/NewRoomCard.svelte";
  import PromptCard from "../cards/PromptCard.svelte";
  import RoomPicks from "../cards/RoomPicks.svelte";
  import YourRooms from "../cards/YourRooms.svelte";
  import ConnectCard from "../ConnectCard.svelte";
  import { welcomeText } from "../copy";
  import { roomCards, type WelcomeLine } from "../model";
  import type { WelcomeSession } from "../session";
  import type { Arrival } from "./arrival.svelte";
  import type { Company } from "./company.svelte";
  import type { NewRoom } from "./newRoom.svelte";
  import type { Listener } from "./speech";
  import type { Wait } from "./wait.svelte";
  /** The card of a line that is not words, by its kind. */
  let {
    kind,
    listener,
    session,
    company,
    wait,
    newRoom,
    arrival,
  }: {
    kind: WelcomeLine["kind"];
    listener: Listener;
    session: WelcomeSession;
    company: Company;
    wait: Wait;
    newRoom: NewRoom;
    arrival: Arrival;
  } = $props();
  const { lang, me, progress, live } = $derived(listener);
  const waiting = $derived(!live.online && !progress.skipped);
</script>

{#if kind === "connect"}<div class="max-w-xl">
    <ConnectCard
      {lang}
      picked={progress.pick}
      skipped={progress.skipped}
      online={!!live.online}
      onpick={session.pick}
      onskip={session.skip}
    />
  </div>
{:else if kind === "prompt" && progress.pick}<PromptCard
    {lang}
    {me}
    pick={progress.pick}
    {live}
    bind:copied={wait.copied}
    bind:helpOpen={wait.helpOpen}
  />{#if waiting}<LaterButton
      label={welcomeText(lang, "skip")}
      onskip={session.skip}
    />{/if}
{:else if kind === "machine" && live.machine && progress.pick}<MachineCard
    {lang}
    pick={progress.pick}
    machine={live.machine.name}
    {session}
  />{#if waiting}<LaterButton
      label={welcomeText(lang, "skip")}
      onskip={session.skip}
    />{/if}
{:else if kind === "rooms"}<YourRooms
    rooms={roomCards(me.books)}
    disabled={arrival.going}
    quiet={welcomeText(lang, "peekNone")}
    onland={arrival.land}
  />
{:else if kind === "org"}<CompanyRooms {lang} {company} onland={arrival.land} />
{:else if kind === "how"}<HowList {lang} />
{:else if kind === "create" && !progress.created && !progress.landed}<NewRoomCard
    {lang}
    draft={newRoom}
  /><RoomPicks
    {lang}
    books={me.books}
    {company}
    disabled={arrival.going || newRoom.making === "busy"}
    onland={arrival.land}
  />
{/if}
