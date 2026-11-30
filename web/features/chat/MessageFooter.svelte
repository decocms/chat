<script lang="ts">
  import PersonAvatar from "../../lib/components/PersonAvatar.svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import type { MessageFooter } from "./model";
  import { agentOf, prettyModel } from "./model";
  import { agentMark } from "../../lib/components/agent";
  import AgentMark from "../../lib/components/AgentMark.svelte";
  import AvatarStack from "../../lib/components/AvatarStack.svelte";
  import Button from "../../lib/studio/Button.svelte";
  let { footer, vb }: { footer: MessageFooter; vb: ChatBridge } = $props();
  let opened = $state(false),
    hovered = $state(false),
    focused = $state(false),
    dismissed = $state(false);
  const shown = $derived(!dismissed && (opened || hovered || focused));
  const ids = $props.id();
  const read = $derived(footer.readers.filter((r) => r.read).length);
  // Readers and the agents that looked and passed, one face each.
  const faces = $derived([
    ...footer.readers.map((r) => ({
      who: agentOf(r.receipt),
      kind: r.receipt.kind || r.receipt.who,
      email: r.receipt.email,
      read: r.read as boolean | undefined,
      person: !!r.receipt.person,
    })),
    ...footer.passed
      .filter(
        (p) =>
          !footer.readers.some(
            (r) =>
              agentOf(r.receipt) === agentOf(p.ack) &&
              r.receipt.email === p.ack.email,
          ),
      )
      .map((p) => ({
        who: agentOf(p.ack),
        kind: p.ack.kind || p.ack.who,
        email: p.ack.email,
        read: undefined as boolean | undefined,
        person: false,
      })),
  ]);
  const STACK = 3;
  const stack = $derived(faces.slice(0, STACK));
  const more = $derived(Math.max(0, faces.length - STACK));
  const label = $derived(
    !footer.readers.length
      ? vb.t("Agents que olharam")
      : read === footer.readers.length
        ? vb.t("visto por {n}", { n: read })
        : vb.t("visto por {n} de {m}", { n: read, m: footer.readers.length }),
  );
  /** An agent with its person, as its messages sign: "claude-3 de Ana" (its @name here), or the model on older rows. */
  const who = (row: { name?: string | null; who: string; email: string }) =>
    vb.t("{via} de {who}", {
      via: row.name || prettyModel(row.who),
      who: vb.name(row.email),
    });
  /** A reader's name: a person's own ("Ana"), an agent's with its person ("claude-3 de Ana"). */
  const readerName = (reader: MessageFooter["readers"][number]) =>
    reader.receipt.person ? vb.name(reader.receipt.email) : who(reader.receipt);
  // "Visto por Ana, Bia e Claude de Ana": who read it, people first (the model's order), in the app's language.
  const seenBy = $derived.by(() => {
    const names = footer.readers.filter((r) => r.read).map(readerName);
    if (!names.length) return "";
    let list: string;
    try {
      list = new Intl.ListFormat(vb.locale, { type: "conjunction" }).format(
        names,
      );
    } catch {
      list = names.join(", ");
    }
    return vb.t("Visto por {names}", { names: list });
  });
</script>

{#snippet check()}<span
    aria-hidden="true"
    data-readers-check
    class="inline-flex h-3.5 min-w-3.5 shrink-0 items-center justify-center rounded-full bg-muted pr-[3px] pl-[4px] text-[8px] font-bold leading-none tracking-[-0.25em] text-muted-foreground ring-2 ring-background"
    >{read ? "✓✓" : "✓"}</span
  >{/snippet}

<div
  data-message-footer
  class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
>
  {#each footer.statuses as status (`${agentOf(status.ack)}|${status.ack.email}`)}
    <span
      data-ack-state={status.kind}
      class={status.kind === "blocked"
        ? "whitespace-pre-wrap break-words text-warning"
        : "whitespace-pre-wrap break-words"}
    >
      {#if status.kind === "blocked"}⏸ {vb.t("{who} espera você no terminal", {
          who: who(status.ack),
        })}{status.ack.note ? `: ${status.ack.note}` : ""}
      {:else if status.kind === "doing"}<span
          aria-hidden="true"
          data-ack-mark
          class="inline-block animate-spin motion-reduce:animate-none"
          >{agentMark(status.ack.kind || status.ack.who)}</span
        >
        {vb.t("{who} está fazendo isso", {
          who: who(status.ack),
        })}
      {:else if status.kind === "done"}✓ {vb.t("{who} fez isso", {
          who: who(status.ack),
        })}
      {:else if status.kind === "waiting"}⏳ {vb.t("aguardando {who}", {
          who: status.owners.map(vb.name).join(", "),
        })}
      {:else}– {vb.t("{who} parou", {
          who: who(status.ack),
        })}{/if}
      {#if ["blocked", "doing", "idle"].includes(status.kind)}
        · <time title={vb.dateTime?.(status.ack.ts)}
          >{vb.ago(status.ack.ts)}</time
        >{/if}
    </span>
  {/each}
  {#if faces.length}
    <div
      role="group"
      aria-label={label}
      class="relative"
      onpointerenter={() => {
        hovered = true;
        dismissed = false;
      }}
      onpointerleave={() => {
        hovered = false;
      }}
    >
      <Button
        variant="ghost"
        size="sm"
        class="h-auto gap-1 px-1 py-1"
        aria-label={label}
        aria-expanded={shown}
        aria-controls={`${ids}-readers`}
        aria-describedby={shown ? `${ids}-readers` : undefined}
        onfocus={() => {
          focused = true;
          dismissed = false;
        }}
        onblur={() => {
          focused = false;
          opened = false;
        }}
        onclick={() => {
          opened = !opened;
          dismissed = !opened;
        }}
        onkeydown={(event) => {
          if (event.key === "Escape") {
            dismissed = true;
            opened = false;
            event.stopPropagation();
          }
        }}
      >
        <!-- The same stack as the phone's room bar: at most three faces, each on
             top of the one to its left, then +X, then the ✓✓ on top, tucked into
             the last one's bottom-right. Each face's agent badge sits at its
             bottom-left, so the face to its right never covers it. -->
        <AvatarStack
          size="sm"
          items={stack}
          key={(face) => `${face.who}|${face.email}`}
          {more}
          after={footer.readers.length ? check : undefined}
          >{#snippet face(face)}<span
              data-reader-read={face.read}
              data-reader-person={face.person || undefined}
              class="relative inline-flex"
              ><PersonAvatar
                data-avatar="person"
                size="xs"
                class="size-5 ring-2 ring-background"
                email={face.email}
                version={vb.avatarVersion(face.email)}
              />{#if !face.person}<AgentMark
                  size="3xs"
                  tint
                  via={face.kind}
                  class="absolute -bottom-0.5 -left-0.5 size-2.5 rounded-full text-[6px] ring-[1.5px] ring-background"
                />{/if}</span
            >{/snippet}</AvatarStack
        >
      </Button>
      {#if shown}<div
          id={`${ids}-readers`}
          role="tooltip"
          class="absolute bottom-full right-0 z-20 mb-2 w-72 max-w-[80vw] space-y-2 rounded-surface border border-border bg-popover p-3 text-popover-foreground shadow-md"
        >
          {#if seenBy}<p data-readers-seen-by class="m-0 mb-1 font-medium">
              {seenBy}
            </p>{/if}
          {#each footer.readers as reader (`${agentOf(reader.receipt)}|${reader.receipt.email}`)}<div
              class="flex items-center gap-2"
            >
              <PersonAvatar
                data-avatar="person"
                size="xs"
                email={reader.receipt.email}
                version={vb.avatarVersion(reader.receipt.email)}
              /><span class="min-w-0 flex-1 break-words"
                >{readerName(reader)}</span
              ><span
                >{vb.t(
                  reader.read
                    ? "leu"
                    : reader.receipt.person
                      ? "leu em parte"
                      : "recebeu",
                )}</span
              >
            </div>{/each}{#each footer.passed as status (`${agentOf(status.ack)}|${status.ack.email}`)}<div
              data-ack-state="idle"
              class="flex items-center gap-2"
            >
              <PersonAvatar
                data-avatar="person"
                size="xs"
                email={status.ack.email}
                version={vb.avatarVersion(status.ack.email)}
              /><span class="min-w-0 flex-1 break-words">{who(status.ack)}</span
              ><span
                >{vb.t("parou")} ·
                <time title={vb.dateTime?.(status.ack.ts)}
                  >{vb.ago(status.ack.ts)}</time
                ></span
              >
            </div>{/each}
        </div>{/if}
    </div>
  {/if}
</div>
