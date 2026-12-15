<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Count from "../../lib/components/Count.svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import { homeText, type HomeLanguage } from "../home/copy";
  import {
    claudeWait,
    homeWaitText,
    personVersion,
    targetHref,
    waitTarget,
    type RoomTarget,
    type Wait,
  } from "../home/model";
  import type { PersonalSession } from "../home/personal";
  import { waitsByAction } from "./groups";
  /**
   * The smart Inbox's right side (approved mock, "Só o que espera você"): what waits for you across your rooms, by
   * what you do (Responder, Aprovar, Revisar, Decidir), one line per item (who, where, how long ago) with one button
   * that opens it. Drawn from the /api/me that the app already has. Not read yet, read and empty, and failed look
   * different: a failed read never says "nothing".
   */
  let {
    personal,
    lang,
    ago,
    onnavigate,
  }: {
    personal: PersonalSession;
    lang: HomeLanguage;
    ago: (time: number) => string;
    onnavigate: (target: RoomTarget) => void;
  } = $props();
  const view = $derived(personal.state);
  const me = $derived($view.me);
  const groups = $derived(waitsByAction(me?.waits ?? []));
  const total = $derived(
    groups.reduce((sum, group) => sum + group.waits.length, 0),
  );
  /** Older than a day: its age shows in red, as "atrasado" in the mock. */
  const LATE_MS = 864e5;
  // Never a client's brand here (mock item 5): your agent is "Seu agent", whichever it is.
  const who = (wait: Wait) =>
    claudeWait(wait)
      ? homeText(lang, "smartYourAgent")
      : wait.author === "ai"
        ? "@vibe"
        : !wait.author
          ? homeText(lang, "you")
          : (wait.author_name || wait.author.split("@")[0] || "").split(" ")[0];
  const where = (wait: Wait) =>
    wait.topic ? `${wait.room} · ${wait.topic}` : wait.room;
  function open(event: MouseEvent, wait: Wait) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    if (
      event.currentTarget instanceof Element &&
      event.currentTarget.isConnected
    )
      onnavigate(waitTarget(wait));
  }
</script>

<section
  data-waits-for-you
  aria-label={homeText(lang, "waitsForYou")}
  aria-busy={!me && !$view.error}
  class="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-4 font-sans text-sm text-foreground"
>
  <h2 class="m-0 flex items-center gap-2 text-sm font-semibold">
    {homeText(lang, "waitsForYou")}{#if total}<Count
        value={total}
        label={String(total)}
      />{/if}
  </h2>
  {#if $view.error}<ErrorState
      compact
      title={homeText(lang, "waitsForYouFailed")}
      onretry={() => void personal.refresh()}
      retryLabel={homeText(lang, "retry")}
    />{/if}
  {#if me}
    {#each groups as group (group.label)}<div data-waits-group={group.label}>
        <h3 class="m-0 pb-1 text-xs font-medium text-muted-foreground">
          {homeText(lang, group.label)} · {group.waits.length}
        </h3>
        <ul class="m-0 flex list-none flex-col gap-0.5 p-0">
          {#each group.waits as wait (wait.book_id + ":" + wait.ref)}{@const late =
              Date.now() - wait.ts > LATE_MS}
            <li
              data-wait={wait.ref}
              data-late={late || undefined}
              title={homeWaitText(wait, lang)}
              class={[
                "flex h-10 min-w-0 items-center gap-2 rounded-control pr-1 pl-2",
                late && "border-l-2 border-destructive bg-destructive/5",
              ]}
            >
              {#if claudeWait(wait) || wait.author === "ai"}<span
                  class="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
                  ><Icon icon="cpu-chip-01" size={14} /></span
                >{:else}<Avatar
                  subject={{
                    kind: "person",
                    email: wait.author || me.email,
                    version: personVersion(me, wait.author || me.email),
                  }}
                  size="xs"
                />{/if}
              <span class="shrink-0 font-medium">{who(wait)}</span>
              <span
                class="min-w-0 flex-1 truncate text-xs text-muted-foreground"
                >{where(wait)} ·
                <span class={late ? "text-destructive" : ""}
                  >{ago(wait.ts)}</span
                ></span
              >
              <Button
                variant="outline"
                size="xs"
                href={targetHref(waitTarget(wait))}
                onclick={(event: MouseEvent) => open(event, wait)}
                >{homeText(lang, group.label)}</Button
              >
            </li>{/each}
        </ul>
      </div>{:else}{#if !$view.error}<p
          data-waits-empty
          class="m-0 text-muted-foreground"
        >
          {homeText(lang, "waitsForYouEmpty")}
        </p>{/if}{/each}
  {:else if !$view.error}<Skeleton class="h-10 w-full" /><Skeleton
      class="h-10 w-full"
    />{/if}
</section>
