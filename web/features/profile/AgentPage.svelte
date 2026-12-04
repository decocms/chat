<script lang="ts">
  import type { AgentResult, ProfileResult } from "../../../shared/schemas";
  import AuthFrame from "../auth/AuthFrame.svelte";
  import { fetchAgent, fetchProfile } from "./api";
  import { profileText, type ProfileLang } from "./copy";
  import ProfileCard from "./ProfileCard.svelte";

  /** /a/<id> (a mention link): the agent, as `@<handle>-<agent>`, and its person's card. The server answers only
   *  what the viewer may see. */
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
  let state = $state<
    "loading" | "missing" | { agent: AgentResult; owner: ProfileResult | null }
  >("loading");
  $effect(() => {
    void load(id).then(async (agent) => {
      state = agent
        ? { agent, owner: await loadProfile(agent.owner) }
        : "missing";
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
    <h1
      data-agent-full
      class="m-0 text-xl font-semibold text-brand-purple-text"
    >
      @{state.agent.full}
    </h1>
    <p class="m-0 text-sm text-muted-foreground">
      {profileText(lang, "agentOf", { owner: state.agent.owner })}
    </p>
    {#if state.owner}<div class="w-72 max-w-full">
        <ProfileCard profile={state.owner} {lang} />
      </div>{/if}
  </main>{/if}
