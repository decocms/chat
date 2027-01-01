<script lang="ts">
  import type { MeResult } from "../../../../shared/schemas";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import MessageRequest from "./MessageRequest.svelte";
  import type { NewMessageState } from "./newMessage.svelte";
  import NewRow from "./NewRow.svelte";
  import { waitingRequests } from "./people";
  import PeopleSearch from "./PeopleSearch.svelte";
  import SentRequest from "./SentRequest.svelte";
  /** What the "+" opens, in its popover or its sheet: what else you can make, then who you write to. */
  const props: {
    message: NewMessageState;
    me: MeResult;
    lang: HomeLanguage;
    sheet: boolean;
    shortcut?: string;
    canGroup: boolean;
    onthread?: () => void;
    onroom?: (trigger?: HTMLElement) => void;
    onbroadcast?: () => void;
    ondismiss?: (email: string) => Promise<void>;
  } = $props();
  const waiting = $derived(waitingRequests(props.me));
  const newThread = () => {
    props.message.close();
    props.onthread?.();
  };
  const newRoom = (button: HTMLElement) => {
    props.message.close();
    props.onroom?.(button);
  };
  const newBroadcast = () => {
    props.message.close();
    props.onbroadcast?.();
  };
</script>

{#if props.onthread}<NewRow
    data-new-thread-row=""
    icon="layers-two-01"
    label={homeText(props.lang, "newThread")}
    shortcut={props.shortcut}
    sheet={props.sheet}
    onpick={newThread}
  />{/if}
{#if props.onroom}<NewRow
    data-new-room=""
    icon="plus"
    label={homeText(props.lang, "new")}
    sheet={props.sheet}
    onpick={newRoom}
  />{/if}
{#if props.onbroadcast}<NewRow
    data-new-broadcast=""
    icon="bell-01"
    label={homeText(props.lang, "newBroadcast")}
    sheet={props.sheet}
    onpick={newBroadcast}
  />{/if}
<p class="m-0 px-1 text-sm font-medium">
  {homeText(props.lang, "newMessage")}
</p>
{#if props.message.stranger}
  <MessageRequest
    email={props.message.stranger}
    bind:draft={props.message.draft}
    busy={props.message.busy}
    lang={props.lang}
    onsend={props.message.connect}
    oncancel={props.message.backToPeople}
  />
{:else}
  <PeopleSearch
    message={props.message}
    lang={props.lang}
    sheet={props.sheet}
    canGroup={props.canGroup}
  />
  {#if waiting.length}<div class="border-t border-border pt-2">
      <p class="m-0 px-1 pb-1 text-xs font-medium text-muted-foreground">
        {homeText(props.lang, "sentList")}
      </p>
      <ul class="m-0 flex list-none flex-col gap-0.5 p-0">
        {#each waiting as request (request.email)}<SentRequest
            email={request.email}
            busy={props.message.busy}
            lang={props.lang}
            ondismiss={props.ondismiss}
          />{/each}
      </ul>
    </div>{/if}
{/if}
{#if props.message.failed}<p
    role="alert"
    class="m-0 px-1 text-xs text-destructive-text"
  >
    {homeText(
      props.lang,
      props.message.picked.length > 1 ? "groupFailed" : "connectFailed",
    )}
  </p>{/if}
