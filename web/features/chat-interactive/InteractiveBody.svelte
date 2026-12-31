<script lang="ts">
  import type { Attachment, Room, Message } from "../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import { cardView, choicesOf, permissionAsk } from "./model";
  import CardView from "./CardView.svelte";
  import ChoicesView from "./ChoicesView.svelte";
  import PermissionAsk from "./PermissionAsk.svelte";
  import PollView from "./PollView.svelte";
  import SmartBrief from "../smart-inbox/SmartBrief.svelte";
  import { briefOf } from "../../../shared/inboxBrief";
  import BroadcastTracker from "../broadcasts/BroadcastTracker.svelte";
  import { trackOf } from "../../../shared/broadcast";
  import { appOpenCardOf } from "../../../shared/appCard";
  import { appRouteTarget } from "../apps/model";
  import AppCard from "../chat/AppCard.svelte";
  let {
    message,
    room,
    actions,
    vb,
  }: { message: Message; room: Room; actions: ChatActions; vb: ChatBridge } =
    $props();
  const rawCard = $derived(message.card),
    rawChoices = $derived(message.choices),
    roomId = $derived(room.id);
  const card = $derived(cardView(rawCard, roomId));
  // chat's summary of the day in your smart Inbox: drawn by SmartBrief, its card is for the other clients.
  const brief = $derived(
    message.author === "ai" && actions.inboxBrief ? briefOf(rawCard) : null,
  );
  // A broadcast's tracking card in your smart Inbox: drawn by BroadcastTracker, its card is for the other clients.
  const track = $derived(
    message.author === "ai" && actions.inboxBrief && !brief
      ? trackOf(rawCard)
      : null,
  );
  // app_open's card: drawn as the app's card, the same as an uploaded room app (shared/appCard.ts).
  const app = $derived.by(() => {
    if (brief || track) return null;
    const spec = appOpenCardOf(rawCard);
    const target = spec ? appRouteTarget(spec.url) : null;
    if (!spec || target?.tool === undefined) return null;
    const inRoom = target.connection === "room";
    const file = inRoom
      ? (room.files || [])
          .filter((f) => f.name === `apps/${target.tool}.html`)
          .reduce<Attachment | undefined>(
            (a, f) => (!a || f.ts > a.ts ? f : a),
            undefined,
          )
      : undefined;
    return {
      target: {
        connection: target.connection,
        tool: target.tool,
        ...(target.args ? { args: target.args } : {}),
      },
      name: spec.title,
      // Who uploaded it (a room app, as on the upload's card), or the connection it comes from.
      who: inRoom
        ? vb.name(file?.author ?? message.author)
        : spec.meta.split(" · ")[0]!,
      fileId: file?.id,
    };
  });
  const choices = $derived(choicesOf(rawChoices));
  const poll = $derived(message.poll ? room.polls?.[message.poll] : undefined);
</script>

{#key `${room.id}:${room.me}:${message.id}:${message.thread}`}
  {#if brief && actions.inboxBrief}<SmartBrief
      {brief}
      {message}
      roomId={room.id}
      port={actions.inboxBrief}
      {vb}
    />{:else if track && actions.inboxBrief}<BroadcastTracker
      {track}
      {message}
      {vb}
      open={actions.inboxBrief.open}
    />{:else if rawCard && rawCard.length > 1_000_000}<pre
      data-card-fallback
      class="max-w-full overflow-auto whitespace-pre-wrap break-words font-mono text-xs">{rawCard}</pre>{:else if app}<div
      data-app-open-card={app.name}
      class="mt-2"
    >
      <AppCard
        target={app.target}
        name={app.name}
        meta={vb.t("App · {who}", { who: app.who })}
        fileId={app.fileId}
        {actions}
        {vb}
      />
    </div>{:else if card}<CardView
      {card}
      {message}
      {room}
      {actions}
      {vb}
    />{/if}
  {#if choices}{#if permissionAsk(message)}<PermissionAsk
        {choices}
        {message}
        {room}
        {actions}
        {vb}
      />{:else}<ChoicesView
        {choices}
        {message}
        {room}
        {actions}
        {vb}
      />{/if}{/if}
  {#if poll}<PollView {poll} {message} {room} {actions} {vb} />{/if}
{/key}
