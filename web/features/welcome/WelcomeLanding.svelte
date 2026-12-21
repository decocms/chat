<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import type { Message } from "../../../shared/room";
  import Avatar from "../../lib/components/Avatar.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import type { ApplicationLanguage } from "../application/copy";
  import { welcomeText, type WelcomeCopyKey } from "./copy";
  import { READING_AFTER_MS, welcomeLanding, type Landing } from "./landing";
  /**
   * The welcome's end, in the room it turned into (RoomScene, over the composer): how your agent's call went (it answers
   * in the room itself, live; nothing here speaks for it), or @chat's welcome when you skipped it, then a card to bring
   * in who works on this with you (the room's link, and the room's own invite dialog). Only for the visit that landed.
   */
  let {
    landing,
    lang,
    messages,
    name,
    link,
    oninvite,
    onconnect,
    writeDoc,
  }: {
    landing: Landing;
    lang: ApplicationLanguage;
    /** The room's messages: an agent's message after your request is its answer. */
    messages: readonly Message[];
    /** Your first name, for the starter doc. */
    name: string;
    /** The room's link. */
    link: string;
    /** The room's invite dialog (by email). */
    oninvite: (trigger: HTMLElement) => void;
    /** The room's agents (Equipe): turn yours on here, or connect one. */
    onconnect: () => void;
    /** The room's doc: write it (the room socket's `doc` command). */
    writeDoc: (text: string) => Promise<boolean>;
  } = $props();
  const say = (key: WelcomeCopyKey, vars?: Record<string, string | number>) =>
    welcomeText(lang, key, vars);
  const agent = $derived(landing.agent);
  const answered = $derived(
    !!agent?.sentAt &&
      messages.some((m) => m.kind === "agent" && m.ts >= agent.sentAt - 30_000),
  );
  // Past READING_AFTER_MS with no answer: your agent is reading the room (calm, nothing breaks).
  let now = $state(Date.now());
  const timer = setInterval(() => (now = Date.now()), 1000);
  onDestroy(() => clearInterval(timer));
  const reading = $derived(
    !!agent?.sentAt && now - agent.sentAt > READING_AFTER_MS,
  );
  // Skipped, in a room you made: a short start for its doc, once.
  onMount(() => {
    if (agent || !landing.made || landing.doc) return;
    void writeDoc(
      say("docTemplate", {
        room: landing.title,
        idea: landing.idea,
        name,
      }),
    ).then((ok) => {
      if (ok)
        welcomeLanding.update((l) =>
          l && l.room === landing.room ? { ...l, doc: true } : l,
        );
    });
  });
  let copied = $state<"idle" | "done" | "failed">("idle");
  async function copyLink() {
    try {
      if (!navigator.clipboard) throw Error("unavailable");
      await navigator.clipboard.writeText(link);
      copied = "done";
    } catch {
      copied = "failed";
    }
  }
  const close = () =>
    welcomeLanding.update((l) =>
      l && l.room === landing.room ? { ...l, closed: true } : l,
    );
  const CARD =
    "flex flex-col gap-3 rounded-2xl bg-card p-3 shadow-edge animate-in duration-300 ease-out [--tw-enter-opacity:0] [--tw-enter-translate-y:0.5rem] motion-reduce:animate-none";
</script>

<div class="flex flex-col gap-2 px-2 pt-2 pb-1" data-welcome-landing>
  {#if agent}{#if !answered}<p
        class="m-0 flex items-center gap-2 px-1 text-sm text-muted-foreground"
        data-welcome-landing-agent={agent.status}
        aria-live="polite"
      >
        <Avatar subject={{ kind: "agent", via: agent.kind }} size="xs" />
        {#if agent.status === "away"}<span class="min-w-0 flex-1"
            >{say("landAway", { agent: agent.name })}</span
          ><Button size="sm" variant="outline" onclick={onconnect}
            >{say("landTurnOn")}</Button
          >{:else if agent.status === "failed"}<span class="min-w-0 flex-1"
            >{say("landFailed", { agent: agent.name })}</span
          >{:else}<Spinner class="size-3.5" /><span class="min-w-0 flex-1"
            >{say(reading ? "landReading" : "landCalled", {
              agent: agent.name,
            })}</span
          >{/if}
      </p>{/if}{:else}<div class={CARD} data-welcome-landing-chat>
      <div class="flex items-start gap-3">
        <Avatar subject={{ kind: "chat" }} size="sm" />
        <p class="m-0 min-w-0 flex-1 text-sm">
          {say(landing.doc ? "landSkippedDoc" : "landSkipped", {
            room: landing.title,
          })}
        </p>
      </div>
      <div>
        <Button size="sm" variant="outline" onclick={onconnect}
          ><Icon icon="plus" size={14} />{say("landConnect")}</Button
        >
      </div>
    </div>{/if}
  <div class={CARD} data-welcome-invite>
    <div class="flex items-center gap-2">
      <Icon icon="user-plus-01" size={16} class="text-muted-foreground" />
      <span class="min-w-0 flex-1 text-sm font-medium"
        >{say("inviteTitle")}</span
      >
      <IconButton label={say("close")} onclick={close}
        ><Icon icon="x" size={14} /></IconButton
      >
    </div>
    <div class="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onclick={() => void copyLink()}
        ><Icon icon={copied === "done" ? "check" : "link-01"} size={14} />{say(
          copied === "done" ? "inviteCopied" : "inviteCopy",
        )}</Button
      >
      <Button
        size="sm"
        variant="outline"
        onclick={(event) => oninvite(event.currentTarget)}
        ><Icon icon="mail-01" size={14} />{say("inviteEmail")}</Button
      >
    </div>
    {#if copied === "failed"}<code
        class="rounded-control bg-muted px-2 py-1 font-mono text-xs break-all select-all"
        >{link}</code
      >{/if}
  </div>
</div>
