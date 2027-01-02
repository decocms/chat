<script lang="ts">
  import type { ChatMessage } from "../../../app/chatTypes";
  import DeferredInteractiveBody from "../../chat-interactive/DeferredInteractiveBody.svelte";
  import type { deployParts } from "../model";
  import { authorName, dayText, SUMMARY, timestamp } from "./look";
  import type { MessageScene } from "./types";
  let {
    deploy,
    group,
    message,
    room,
    actions,
    vb,
  }: MessageScene & {
    deploy: NonNullable<ReturnType<typeof deployParts>>;
    /** The run of deploys, the oldest first. */
    group: readonly ChatMessage[];
  } = $props();
  const newestFirst = () => [...group].reverse();
  const many = () => group.length > 1;
  const title = () =>
    many() ? vb.t("{n} deploys", { n: group.length }) : deploy.title;
  const changes = () =>
    deploy.changes === 1
      ? vb.t("1 mudança")
      : vb.t("{n} mudanças", { n: deploy.changes });
</script>

<details class="space-y-2">
  <summary class={SUMMARY} data-deploy-summary
    ><b>{title()}</b>{#if many()}
      · {deploy.title}{:else if deploy.changes}
      · {changes()}{/if}
    · {authorName(room.id, message, vb)} ·
    <time title={timestamp(message, vb)}>{dayText(message.ts, vb)}</time
    ></summary
  >{#each newestFirst() as banner (banner.id)}<DeferredInteractiveBody
      message={banner}
      {room}
      {actions}
      {vb}
    />{/each}
</details>
