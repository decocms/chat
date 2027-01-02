<script lang="ts">
  import { botAvatarUrl } from "../../../../shared/avatar";
  import { agentVia } from "../../../lib/components/agent";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import { agentPictureOf } from "../../../lib/components/avatar";
  import { isBot } from "../model";
  import AuthorCard from "./AuthorCard.svelte";
  import { authorName } from "./look";
  import type { MessageScene } from "./types";
  /** Who wrote it. An agent's tile has the person it speaks for in the corner; a webhook or a channel bot is a system,
   *  not a person's agent: a plain tile. */
  let { message, room, actions, vb }: MessageScene = $props();
  const FOCUS = "focus-visible:outline-2 focus-visible:outline-ring";
  const square = () => message.author === "ai" || isBot(message);
  const name = () => authorName(room.id, message, vb);
  // Each picture is looked up in `subject`: a tile hears of one that goes away only when its subject is new.
</script>

<AuthorCard
  {message}
  {room}
  {actions}
  {vb}
  label={message.author === "ai" ? "chat" : name()}
  class="inline-flex {square() ? 'rounded-lg' : 'rounded-full'} {FOCUS}"
  >{#if message.author === "ai"}<Avatar
      subject={{ kind: "chat" }}
      size="base"
    />{:else if isBot(message)}<Avatar
      subject={{ kind: "bot", picture: botAvatarUrl(room.id, message) }}
      size="base"
      data-avatar="webhook"
    />{:else if message.kind === "agent"}<div
      class="relative size-10"
      title={name()}
    >
      <Avatar
        subject={{
          kind: "agent",
          via: agentVia(message),
          picture: agentPictureOf(room.id, message.agent_id, vb.agentsById),
        }}
        size="base"
        tint
        class="text-lg"
      /><Avatar
        subject={{
          kind: "person",
          email: message.author,
          version: vb.avatarVersion(message.author),
        }}
        size="xs"
        data-avatar="person"
        class="absolute -right-1.5 -bottom-1.5 size-5 ring-2 ring-background"
      />
    </div>{:else}<Avatar
      subject={{
        kind: "person",
        email: message.author,
        version: vb.avatarVersion(message.author),
      }}
      size="base"
      data-avatar="person"
    />{/if}</AuthorCard
>
