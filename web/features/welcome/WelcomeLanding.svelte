<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import type { Message } from "../../../shared/room";
  import Avatar from "../../lib/components/Avatar.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import CardInset from "../../lib/studio/CardInset.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogFooter from "../../lib/studio/DialogFooter.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import { registerDialog } from "../../lib/studio/dialogController";
  import Icon from "../../lib/studio/Icon.svelte";
  import InputGroup from "../../lib/studio/InputGroup.svelte";
  import InputGroupAddon from "../../lib/studio/InputGroupAddon.svelte";
  import InputGroupInput from "../../lib/studio/InputGroupInput.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import type { ApplicationLanguage } from "../application/copy";
  import { createPeopleRequest } from "../people/api";
  import { inviteIssue, splitEmails, type PeopleRoom } from "../people/model";
  import { createPeopleSession } from "../people/session";
  import { welcomeText, type WelcomeCopyKey } from "./copy";
  import { READING_AFTER_MS, welcomeLanding, type Landing } from "./landing";
  /**
   * The welcome's end, in the room it turned into: one dialog over the room, "Sua sala está pronta" (mock v3, Pamela,
   * deco.chat thread 88c30e5a). It shows how your agent's call goes (it answers in the room itself, live; nothing here
   * speaks for it), or @chat's welcome when you skipped it, then who to bring in: the room's link, and an inline row of
   * emails that sends the room's invites (POST /api/books/:id/members, as the Equipe's "Convidar"). Only for the visit
   * that landed. Closing it ends the landing: the room's "Começando a sala" banner does not come back (RoomScene).
   */
  let {
    landing,
    lang,
    messages,
    name,
    link,
    room,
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
    /** The room as its People list knows it: who is in, who is invited. */
    room: PeopleRoom;
    /** The room's agents (Equipe): turn yours on here, or connect one. */
    onconnect: () => void;
    /** The room's doc: write it (the room socket's `doc` command). */
    writeDoc: (text: string) => Promise<boolean>;
  } = $props();
  const say = (key: WelcomeCopyKey, vars?: Record<string, string | number>) =>
    welcomeText(lang, key, vars);
  const agent = $derived(landing.agent);
  const open = $derived(!landing.closed);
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
  type Stage =
    | "calling"
    | "called"
    | "reading"
    | "answered"
    | "away"
    | "failed"
    | "skipped";
  const stage = $derived<Stage>(
    !agent
      ? "skipped"
      : agent.status === "away" || agent.status === "failed"
        ? agent.status
        : agent.status === "calling"
          ? "calling"
          : answered
            ? "answered"
            : reading
              ? "reading"
              : "called",
  );
  const HEAD: Record<
    Exclude<Stage, "skipped">,
    [WelcomeCopyKey, WelcomeCopyKey]
  > = {
    calling: ["landCalling", "landCallingNote"],
    called: ["landCalled", "landCalledNote"],
    reading: ["landReading", "landReadingNote"],
    answered: ["landAnswered", "landAnsweredNote"],
    away: ["landAway", "landAwayNote"],
    failed: ["landFailed", "landFailedNote"],
  };
  type Step = { key: WelcomeCopyKey; state: "done" | "now" | "wait" };
  const steps = $derived.by((): Step[] => {
    if (stage === "calling")
      return [
        { key: "stepRoom", state: "done" },
        { key: "stepSending", state: "now" },
        { key: "stepLater", state: "wait" },
      ];
    if (stage === "called" || stage === "reading")
      return [
        { key: "stepRoom", state: "done" },
        { key: "stepSent", state: "done" },
        { key: "stepWriting", state: "now" },
      ];
    if (stage === "answered")
      return [
        { key: "stepRoom", state: "done" },
        { key: "stepSentShort", state: "done" },
        { key: "stepDone", state: "done" },
      ];
    return [];
  });
  /** A line with your agent's @name in its own color. */
  const mention = (text: string) => {
    const at = agent ? `@${agent.name}` : "";
    const index = at ? text.indexOf(at) : -1;
    return index < 0
      ? { before: text, at: "", after: "" }
      : {
          before: text.slice(0, index),
          at,
          after: text.slice(index + at.length),
        };
  };
  const MENTION = {
    claude: "text-agent-claude-text",
    codex: "text-agent-codex-text",
    opencode: "text-agent-opencode-text",
  };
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

  const close = () =>
    welcomeLanding.update((l) =>
      l && l.room === landing.room ? { ...l, closed: true } : l,
    );
  $effect(() => {
    if (open) return registerDialog(close);
  });
  function connect() {
    close();
    onconnect();
  }

  // "Copiar link de convite" → "Copiado" for 2 s.
  let copied = $state<"idle" | "done" | "failed">("idle");
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(copiedTimer));
  async function copyLink() {
    clearTimeout(copiedTimer);
    try {
      if (!navigator.clipboard) throw Error("unavailable");
      await navigator.clipboard.writeText(link);
      copied = "done";
      copiedTimer = setTimeout(() => (copied = "idle"), 2000);
    } catch {
      copied = "failed";
    }
  }

  // "Convidar por e-mail": one inline row; each email is the room's invite, as the Equipe's dialog sends it.
  const people = untrack(() => createPeopleSession(room.id));
  const http = untrack(() => createPeopleRequest(room.id));
  $effect(() => people.sync(room));
  let alive = true;
  onDestroy(() => {
    alive = false;
    people.dispose();
  });
  let mailOpen = $state(false),
    emails = $state(""),
    sending = $state(false),
    result = $state<{ ok: boolean; text: string } | null>(null),
    field = $state<HTMLInputElement | null>(null);
  async function toggleMail() {
    mailOpen = !mailOpen;
    result = null;
    if (mailOpen) {
      await tick();
      field?.focus();
    }
  }
  async function send(event: SubmitEvent) {
    event.preventDefault();
    if (sending) return;
    const list = splitEmails(emails);
    if (!list.length) return;
    const bad = list.filter((email) => inviteIssue(room, email));
    if (bad.length) {
      result = {
        ok: false,
        text: say("inviteInvalid", { emails: bad.join(", ") }),
      };
      return;
    }
    sending = true;
    result = null;
    const results = await Promise.all(
      list.map((email) =>
        people.mutate(
          room.pending?.includes(email) ? "resend" : "invite",
          email,
          http,
        ),
      ),
    );
    if (!alive) return;
    sending = false;
    const failed = list.filter((_, index) => !results[index]);
    const sent = list.filter((_, index) => results[index]);
    if (failed.length) {
      emails = failed.join(", ");
      result = {
        ok: false,
        text: say("inviteFailed", { emails: failed.join(", ") }),
      };
      return;
    }
    emails = "";
    result = {
      ok: true,
      text:
        sent.length === 1
          ? say("inviteSent", { who: sent[0]! })
          : say("inviteSentMany", { n: sent.length }),
    };
  }
</script>

<Dialog
  {open}
  onOpenChange={(next) => {
    if (!next) close();
  }}
>
  <DialogContent
    data-welcome-landing
    class="max-h-[90dvh] overflow-auto font-sans text-sm text-foreground"
    closeLabel={say("close")}
    onOpenAutoFocus={(event) => {
      // The way on is the room: focus starts on "Ir para a sala", not on the first invite button.
      event.preventDefault();
      document.querySelector<HTMLElement>("[data-welcome-go]")?.focus();
    }}
  >
    <DialogHeader class="pr-8 text-left">
      <div class="relative mb-3 size-10">
        <Avatar subject={{ kind: "room", title: landing.title }} size="base" />
        <span
          class="absolute -right-1 -bottom-1 flex size-4.5 items-center justify-center rounded-full bg-success text-success-foreground ring-2 ring-card"
          ><Icon icon="check" size={12} /></span
        >
      </div>
      <DialogTitle class="font-sans">{say("landReady")}</DialogTitle>
      <DialogDescription
        ><span class="font-medium text-foreground">{landing.title}</span
        >{#if landing.idea}{" · "}{landing.idea}{/if}</DialogDescription
      >
    </DialogHeader>

    <CardInset
      class="flex flex-col gap-2.5 rounded-control"
      data-welcome-landing-agent={stage}
      aria-live="polite"
    >
      {#if agent}{@const [title, note] =
          HEAD[stage as Exclude<Stage, "skipped">]}{@const line = mention(
          say(title, { agent: agent.name }),
        )}
        <div class="flex items-start gap-2.5">
          <Avatar subject={{ kind: "agent", via: agent.kind }} size="sm" />
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <p class="m-0 font-medium">
              {line.before}<span class={MENTION[agent.kind]}>{line.at}</span
              >{line.after}
            </p>
            <p class="m-0 text-xs text-muted-foreground">{say(note)}</p>
          </div>
          {#if stage === "away"}<Button
              size="sm"
              variant="outline"
              onclick={connect}>{say("landTurnOn")}</Button
            >{/if}
        </div>
        {#if steps.length}<ul
            class="m-0 flex list-none flex-col gap-1.5 p-0 pl-10.5 text-xs text-muted-foreground"
          >
            {#each steps as step (step.key)}<li
                class={[
                  "flex items-center gap-2",
                  step.state === "now" && "text-foreground",
                ]}
                data-step={step.state}
              >
                {#if step.state === "done"}<Icon
                    icon="check-circle"
                    size={14}
                    class="text-success"
                  />{:else if step.state === "now"}<Spinner
                    class="size-3.5"
                  />{:else}<span
                    class="size-3.5 shrink-0 rounded-full border-[1.5px] border-input"
                  ></span>{/if}{say(step.key, { agent: agent.name })}
              </li>{/each}
          </ul>{/if}
      {:else}
        <div class="flex items-start gap-2.5" data-welcome-landing-chat>
          <Avatar subject={{ kind: "chat" }} size="sm" />
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <p class="m-0 font-medium">
              {say("landSkipped", { room: landing.title })}
            </p>
            <p class="m-0 text-xs text-muted-foreground">
              {say(landing.doc ? "landSkippedDocNote" : "landSkippedNote")}
            </p>
          </div>
        </div>
        <div class="pl-10.5">
          <Button size="sm" variant="outline" onclick={connect}
            ><Icon icon="plus" size={14} />{say("landConnect")}</Button
          >
        </div>
      {/if}
    </CardInset>

    <div class="flex min-w-0 flex-col gap-3" data-welcome-invite>
      <div class="flex flex-col gap-0.5">
        <p class="m-0 font-medium">{say("inviteTitle")}</p>
        <p class="m-0 text-xs text-muted-foreground">{say("inviteNote")}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <Button
          variant="outline"
          class="min-w-49"
          aria-live="polite"
          data-welcome-copy={copied}
          onclick={() => void copyLink()}
          ><Icon
            icon={copied === "done" ? "check" : "link-01"}
            class={copied === "done" ? "text-success" : undefined}
          />{say(copied === "done" ? "inviteCopied" : "inviteCopy")}</Button
        >
        <Button
          variant="outline"
          class={mailOpen ? "bg-accent" : undefined}
          aria-expanded={mailOpen}
          aria-controls="welcome-invite-mail"
          data-welcome-mail
          onclick={() => void toggleMail()}
          ><Icon icon="mail-01" />{say("inviteEmail")}</Button
        >
      </div>
      {#if copied === "failed"}<code
          class="rounded-control bg-muted px-2 py-1 font-mono text-xs break-all select-all"
          >{link}</code
        >{/if}
      {#if mailOpen}<form
          id="welcome-invite-mail"
          class="flex flex-col gap-1.5"
          onsubmit={(event) => void send(event)}
        >
          <div class="flex gap-2">
            <InputGroup>
              <InputGroupAddon class="pr-0"
                ><Icon icon="mail-01" /></InputGroupAddon
              ><InputGroupInput
                bind:ref={field}
                bind:value={emails}
                type="text"
                inputmode="email"
                autocomplete="off"
                aria-label={say("inviteEmails")}
                aria-invalid={result && !result.ok ? true : undefined}
                placeholder={say("invitePlaceholder")}
                oninput={() => (result = null)}
              />
            </InputGroup>
            <Button
              type="submit"
              variant="outline"
              class="h-9"
              disabled={sending || !emails.trim()}
              aria-busy={sending || undefined}
              >{#if sending}<Spinner size="xs" />{/if}{say(
                "inviteSend",
              )}</Button
            >
          </div>
          {#if result}<p
              role={result.ok ? "status" : "alert"}
              class={[
                "m-0 text-xs",
                result.ok ? "text-success" : "text-destructive-text",
              ]}
            >
              {result.text}
            </p>{/if}
        </form>{/if}
    </div>

    <DialogFooter>
      <Button onclick={close} data-welcome-go
        >{say("goToRoom")}<Icon icon="arrow-right" /></Button
      >
    </DialogFooter>
  </DialogContent>
</Dialog>
