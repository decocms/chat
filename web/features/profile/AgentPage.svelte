<script lang="ts">
  import type { AgentResult, ProfileResult } from "../../../shared/schemas";
  import AuthFrame from "../auth/AuthFrame.svelte";
  import { fetchAgent, fetchProfile } from "./api";
  import { profileText, type ProfileLang } from "./copy";
  import AgentCard from "./AgentCard.svelte";

  /** /a/<id> (a mention link): the agent's own card (AgentCard) in large, as a click on it in a room opens it; its
   *  person's face links to their profile. The server answers only what the viewer may see. */
  let {
    id,
    lang,
    load = fetchAgent,
    loadProfile = fetchProfile,
  }: {
    id: string;
    lang: ProfileLang;
    load?: (id: string) => Promise<AgentResult | null>;
    loadProfile?: (who: string) => Promise<ProfileResult | null>;
  } = $props();
  let state = $state<"loading" | "missing" | { agent: AgentResult }>("loading");
  $effect(() => {
    void load(id).then((agent) => {
      state = agent ? { agent } : "missing";
    });
  });
</script>

<svelte:head
  ><title
    >{typeof state === "object" ? `@${state.agent.full}` : "deco.chat"} · deco.chat</title
  ></svelte:head
>
{#if state === "loading"}<main
    class="flex min-h-dvh items-center justify-center bg-background text-sm text-muted-foreground"
  >
    {profileText(lang, "loading")}
  </main>{:else if state === "missing"}<AuthFrame
    title={profileText(lang, "agentMissing")}
    ><p>{profileText(lang, "agentMissingBody")}</p></AuthFrame
  >{:else}<main
    data-view="agent"
    class="flex min-h-dvh flex-col items-center gap-4 bg-background px-4 pt-12 font-sans text-foreground"
  >
    <h1 class="sr-only">@{state.agent.full}</h1>
    <div class="w-96 max-w-full">
      <AgentCard
        owner={state.agent.owner}
        name={state.agent.name}
        kind={state.agent.kind}
        full={state.agent.full}
        {lang}
        large
        {loadProfile}
        >{#snippet ownerTrigger(face, handle)}<a
            data-agent-owner-link
            href={`/u/${handle}`}
            class="no-underline">{@render face()}</a
          >{/snippet}</AgentCard
      >
    </div>
  </main>{/if}
