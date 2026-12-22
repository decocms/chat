<script lang="ts">
  import { errorText } from "../snackbar/errors";
  // "Novo comunicado" (shared/broadcast.ts): one message to a group, where each person gets their own thread in the DM
  // with you and marks it done. Two steps in one dialog:
  //   1. Para: chips for your company's domains, rooms you are in and people (the same search as a DM, and the
  //      server's past the 200 people of /api/me). The server resolves the list (POST /api/broadcasts/preview) as you
  //      pick: the count, each person with why they are in it (a remove button each), and who is left out and why.
  //   2. Mensagem: title, text, Feito or Ciente, an optional due day. "Enviar" waits 5 s with "Desfazer" (only the
  //      app knows about it), then sends once: the draft's client_id makes a retry return the first broadcast.
  // The caps (200 people, 10 a day) are on screen, and the server's refusals show as it words them.
  import { parseDate, type DateValue } from "@internationalized/date";
  import { onDestroy, untrack } from "svelte";
  import Avatar from "../../lib/components/Avatar.svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import { navRow } from "../../lib/components/navRow";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Calendar from "../../lib/studio/Calendar.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import ToggleGroup from "../../lib/studio/ToggleGroup.svelte";
  import ToggleGroupItem from "../../lib/studio/ToggleGroupItem.svelte";
  import {
    BROADCAST_BODY_MAX,
    BROADCAST_DAY_MAX,
    BROADCAST_MAX_PEOPLE,
    BROADCAST_TITLE_MAX,
    type BroadcastMode,
  } from "../../../shared/broadcast";
  import type {
    BroadcastPreviewResult,
    MeResult,
  } from "../../../shared/schemas";
  import { contacts, matchContacts } from "../app-navigation/contacts";
  import type { BroadcastApi } from "./api";
  import { BROADCAST_UNDO_MS, broadcastComposerRoom } from "./composer";
  import {
    audienceBody,
    audienceEmpty,
    audienceRooms,
    dueLabel,
    emptyAudience,
    excludedLabel,
    excludedSummary,
    matches,
    mergePeople,
    today,
    viaLabel,
    type BroadcastDraftAudience,
    type BroadcastPerson,
    type Copy,
  } from "./model";

  let {
    open = $bindable(false),
    me,
    lang,
    t,
    api,
    onsent,
  }: {
    open?: boolean;
    me: MeResult;
    lang: "pt" | "en";
    t: Copy;
    api: BroadcastApi;
    /** Sent: the broadcast's id (the page opens its thread in your smart Inbox). */
    onsent: (id: string) => void;
  } = $props();

  // ---- the draft: it stays while the dialog is closed, until it is sent ----
  let step = $state<"audience" | "write">("audience");
  let audience = $state<BroadcastDraftAudience>(emptyAudience());
  let title = $state(""),
    body = $state(""),
    mode = $state<BroadcastMode>("done"),
    due = $state<string | null>(null);
  /** One id per draft: a retry of the same send gets the first broadcast (POST /api/broadcasts). */
  let clientId = $state(crypto.randomUUID());

  // ---- Para ----
  let query = $state(""),
    field = $state<HTMLInputElement | null>(null);
  let domains = $state<string[]>([]);
  const rooms = $derived(audienceRooms(me));
  const all = $derived(contacts(me));
  let found = $state<BroadcastPerson[]>([]);
  const typed = $derived(query.trim());
  const pickedEmails = $derived(audience.people.map((p) => p.email));
  const people = $derived(
    typed
      ? mergePeople(
          matchContacts(all, typed).map(({ email, name, avatar }) => ({
            email,
            name,
            avatar,
          })),
          found,
          pickedEmails,
          me.email,
        )
      : [],
  );
  const roomHits = $derived(
    rooms
      .filter(
        (room) =>
          !audience.rooms.some((r) => r.id === room.id) &&
          (!typed || matches(room.title, typed)),
      )
      .slice(0, typed ? 4 : 3),
  );
  const domainHits = $derived(
    domains.filter(
      (d) =>
        !audience.domains.includes(d) && (!typed || matches(`@${d}`, typed)),
    ),
  );

  // "Comunicado para a sala" (a room's menu): that room's chip joins the draft, once.
  let fromRoom = false;
  $effect(() => {
    const room = $broadcastComposerRoom;
    if (!open || !room) return;
    broadcastComposerRoom.set(null);
    fromRoom = true;
    untrack(() => {
      if (sendAt || sending) return;
      step = "audience";
      if (!audience.rooms.some((r) => r.id === room.id))
        audience.rooms = [...audience.rooms, room];
    });
  });
  // Your company's domains, once per opening (the server counts it as the screen being opened, and from where).
  let domainsAsked = false;
  $effect(() => {
    if (!open || domainsAsked) return;
    domainsAsked = true;
    const ask = new AbortController();
    api
      .domains(ask.signal, fromRoom ? "room" : undefined)
      .then((r) => (domains = r.domains))
      .catch(() => (domainsAsked = false));
    return () => ask.abort();
  });
  $effect(() => {
    if (!open) domainsAsked = fromRoom = false;
  });

  // The server's people search, past the 200 of /api/me: 250 ms after the last key, two characters at least.
  $effect(() => {
    const q = typed;
    if (!open || q.length < 2) {
      found = [];
      return;
    }
    const ask = new AbortController();
    const timer = setTimeout(() => {
      api
        .people(q, ask.signal)
        .then((r) => {
          if (q === typed) found = r.people;
        })
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(timer);
      ask.abort();
    };
  });

  // ---- the live list (POST /api/broadcasts/preview) ----
  let preview = $state<BroadcastPreviewResult | null>(null),
    previewError = $state(""),
    previewBusy = $state(false);
  const audienceKey = $derived(JSON.stringify(audienceBody(audience)));
  $effect(() => {
    const key = audienceKey;
    if (!open) return;
    if (audienceEmpty(audience)) {
      preview = null;
      previewError = "";
      previewBusy = false;
      return;
    }
    const ask = new AbortController();
    previewBusy = true;
    const timer = setTimeout(() => {
      api
        .preview(JSON.parse(key), ask.signal)
        .then((r) => {
          preview = r;
          previewError = "";
        })
        .catch((e: unknown) => {
          if (ask.signal.aborted) return;
          preview = null;
          previewError = failure(e, "Não deu para ver quem recebe.");
        })
        .finally(() => {
          if (!ask.signal.aborted) previewBusy = false;
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      ask.abort();
    };
  });
  const count = $derived(preview?.count ?? 0);
  const over = $derived(!!preview?.over);

  /** Never the server's text (snackbar/errors.ts): the code's sentence, else the action's. */
  const failure = (e: unknown, action: string) => t(errorText(e, action));
  function addPerson(person: BroadcastPerson) {
    audience.people = [...audience.people, person];
    audience.exclude = audience.exclude.filter((e) => e !== person.email);
    query = "";
    field?.focus();
  }
  function addRoom(room: { id: string; title: string }) {
    audience.rooms = [...audience.rooms, room];
    query = "";
    field?.focus();
  }
  function addDomain(domain: string) {
    audience.domains = [...audience.domains, domain];
    query = "";
    field?.focus();
  }
  /** Takes one person out of the list ("Excluídos": removido por você). */
  function exclude(email: string) {
    if (!audience.exclude.includes(email))
      audience.exclude = [...audience.exclude, email];
  }
  function restore(email: string) {
    audience.exclude = audience.exclude.filter((e) => e !== email);
  }
  const chipClose =
    "flex size-4 cursor-pointer items-center justify-center rounded-full hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid";
  const row = navRow({ variant: "list", class: "min-h-10 flex-1" });

  // ---- Mensagem and the send ----
  let dueOpen = $state(false);
  const dueDate = $derived<DateValue | undefined>(
    due ? parseDate(due) : undefined,
  );
  const first = parseDate(today());
  const ready = $derived(!!title.trim() && !!body.trim() && count > 0 && !over);
  let sendAt = $state<number | null>(null),
    now = $state(Date.now()),
    sending = $state(false),
    sendError = $state("");
  let undoTimer: ReturnType<typeof setTimeout> | undefined,
    tick: ReturnType<typeof setInterval> | undefined;
  const left = $derived(
    sendAt ? Math.max(1, Math.ceil((sendAt - now) / 1000)) : 0,
  );
  function stopCountdown() {
    clearTimeout(undoTimer);
    clearInterval(tick);
    sendAt = null;
  }
  /** "Enviar": 5 s of "Desfazer" first; only then the request. */
  function startSend() {
    if (!ready || sendAt || sending) return;
    sendError = "";
    now = Date.now();
    sendAt = now + BROADCAST_UNDO_MS;
    tick = setInterval(() => (now = Date.now()), 250);
    undoTimer = setTimeout(() => {
      stopCountdown();
      void send();
    }, BROADCAST_UNDO_MS);
  }
  async function send() {
    sending = true;
    try {
      const out = await api.send(
        {
          client_id: clientId,
          title: title.trim(),
          body: body.trim(),
          mode,
          due,
          audience: audienceBody(audience),
        },
        AbortSignal.timeout(20_000),
      );
      reset();
      open = false;
      onsent(out.id);
    } catch (e) {
      sendError = failure(e, "Comunicado não enviado.");
    } finally {
      sending = false;
    }
  }
  function reset() {
    step = "audience";
    audience = emptyAudience();
    title = body = query = "";
    mode = "done";
    due = null;
    preview = null;
    sendError = previewError = "";
    clientId = crypto.randomUUID();
  }
  // Closing the dialog during the 5 s is "Desfazer".
  $effect(() => {
    if (!open && untrack(() => sendAt)) stopCountdown();
  });
  onDestroy(stopCountdown);
</script>

{#snippet chip(
  label: string,
  remove: () => void,
  removeLabel: string,
  person?: BroadcastPerson,
)}
  <li>
    <Badge variant="outline" size="lg" class="max-w-full gap-1 pr-1"
      >{#if person}<Avatar
          subject={{
            kind: "person",
            email: person.email,
            version: person.avatar,
          }}
          size="2xs"
        />{/if}<span class="max-w-48 truncate">{label}</span><button
        type="button"
        aria-label={removeLabel}
        disabled={!!sendAt || sending}
        class={chipClose}
        onclick={remove}><Icon icon="x" class="size-3" /></button
      ></Badge
    >
  </li>
{/snippet}

<TitledDialog
  bind:open
  title={t("Novo comunicado")}
  description={step === "audience"
    ? t("Cada pessoa recebe uma thread na DM com você e marca quando fizer.")
    : count === 1
      ? t("Para 1 pessoa")
      : t("Para {n} pessoas", { n: count })}
  closeLabel={t("Fechar")}
  initialFocus={() => field}
  class="gap-3 md:max-w-xl"
>
  <div data-broadcast-composer={step} class="flex min-h-0 flex-col gap-3">
    {#if step === "audience"}
      <section class="flex flex-col gap-2" aria-label={t("Para")}>
        <Label for="broadcast-to" class="text-xs text-muted-foreground"
          >{t("Para")}</Label
        >
        {#if !audienceEmpty(audience)}<ul
            data-broadcast-chips
            class="m-0 flex list-none flex-wrap gap-1 p-0"
          >
            {#each audience.domains as domain (domain)}{@render chip(
                t("Todos de @{domain}", { domain }),
                () =>
                  (audience.domains = audience.domains.filter(
                    (d) => d !== domain,
                  )),
                t("Tirar {name}", { name: `@${domain}` }),
              )}{/each}
            {#each audience.rooms as room (room.id)}{@render chip(
                t("Sala: {room}", { room: room.title }),
                () =>
                  (audience.rooms = audience.rooms.filter(
                    (r) => r.id !== room.id,
                  )),
                t("Tirar {name}", { name: room.title }),
              )}{/each}
            {#each audience.people as person (person.email)}{@render chip(
                person.name || person.email,
                () =>
                  (audience.people = audience.people.filter(
                    (p) => p.email !== person.email,
                  )),
                t("Tirar {name}", { name: person.name || person.email }),
                person,
              )}{/each}
          </ul>{/if}
        <Input
          id="broadcast-to"
          bind:ref={field}
          bind:value={query}
          type="text"
          inputmode="search"
          autocomplete="off"
          placeholder={t("Buscar pessoas, salas ou @domínio")}
          onkeydown={(event) => {
            if (event.key === "Backspace" && !query && audience.people.length)
              audience.people = audience.people.slice(0, -1);
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (people[0]) addPerson(people[0]);
            else if (roomHits[0] && typed) addRoom(roomHits[0]);
            else if (domainHits[0] && typed) addDomain(domainHits[0]);
          }}
        />
        {#if domainHits.length || roomHits.length || people.length || typed}<ul
            data-broadcast-suggestions
            class="m-0 flex max-h-56 list-none flex-col gap-0.5 overflow-y-auto p-0"
          >
            {#each domainHits as domain (domain)}<li>
                <button
                  type="button"
                  class={row}
                  data-broadcast-add-domain={domain}
                  onclick={() => addDomain(domain)}
                  ><Icon icon="globe-01" class="size-4 shrink-0" /><span
                    class="min-w-0 flex-1 truncate"
                    >{t("Todos de @{domain}", { domain })}</span
                  ><span class="shrink-0 text-xs text-muted-foreground"
                    >{t("sua empresa")}</span
                  ></button
                >
              </li>{/each}
            {#each roomHits as room (room.id)}<li>
                <button
                  type="button"
                  class={row}
                  data-broadcast-add-room={room.id}
                  onclick={() => addRoom(room)}
                  ><Icon icon="hash-02" class="size-4 shrink-0" /><span
                    class="min-w-0 flex-1 truncate"
                    >{t("Sala: {room}", { room: room.title })}</span
                  ><span class="shrink-0 text-xs text-muted-foreground"
                    >{t("membros")}</span
                  ></button
                >
              </li>{/each}
            {#each people as person (person.email)}<li>
                <button
                  type="button"
                  class={row}
                  data-broadcast-add-person={person.email}
                  onclick={() => addPerson(person)}
                  ><Avatar
                    subject={{
                      kind: "person",
                      email: person.email,
                      version: person.avatar,
                    }}
                    size="sm"
                  /><span class="min-w-0 flex-1"
                    ><span class="block truncate"
                      >{person.name || person.email}</span
                    ><span class="block truncate text-xs text-muted-foreground"
                      >{person.email}</span
                    ></span
                  ></button
                >
              </li>{/each}
            {#if typed && !people.length && !roomHits.length && !domainHits.length}<li
                class="px-2 py-1 text-xs text-muted-foreground"
              >
                {typed.length < 2
                  ? t("Digite mais uma letra")
                  : t("Ninguém que você pode chamar na DM com esse nome")}
              </li>{/if}
          </ul>{/if}
      </section>

      <section
        data-broadcast-preview
        aria-label={t("Quem recebe")}
        aria-busy={previewBusy || undefined}
        class="flex min-h-0 flex-col gap-2 border-t border-border pt-3"
      >
        <div class="flex items-center gap-2">
          <h3 class="m-0 flex-1 text-sm font-medium" data-broadcast-count>
            {#if audienceEmpty(audience)}{t(
                "Ninguém escolhido ainda",
              )}{:else if preview}{count === 1
                ? t("1 pessoa")
                : t("{n} pessoas", { n: count })}{:else}&nbsp;{/if}
          </h3>
          {#if previewBusy}<Spinner class="size-4" />{/if}
        </div>
        <p class="m-0 text-xs text-muted-foreground">
          {t(
            "No máximo {max} pessoas por comunicado e {day} comunicados por dia. Só quem você já pode chamar na DM.",
            { max: BROADCAST_MAX_PEOPLE, day: BROADCAST_DAY_MAX },
          )}
        </p>
        {#if previewError}<p
            role="alert"
            class="m-0 text-xs text-destructive"
            data-broadcast-error
          >
            {previewError}
          </p>{/if}
        {#if over}<p role="alert" class="m-0 text-xs text-destructive">
            {t(
              "São {n} pessoas: o máximo é {max}. Tire uma regra ou algumas pessoas.",
              {
                n: count,
                max: BROADCAST_MAX_PEOPLE,
              },
            )}
          </p>{/if}
        {#if preview?.recipients.length}<ul
            data-broadcast-recipients
            class="m-0 flex max-h-64 list-none flex-col gap-0.5 overflow-y-auto p-0"
          >
            {#each preview.recipients as person (person.email)}<li
                data-broadcast-recipient={person.email}
                class="flex min-h-10 items-center gap-2 rounded-control px-2"
              >
                <Avatar
                  subject={{
                    kind: "person",
                    email: person.email,
                    version: person.avatar,
                  }}
                  size="sm"
                /><span class="min-w-0 flex-1"
                  ><span class="block truncate text-sm"
                    >{person.name || person.email}</span
                  ><span class="block truncate text-xs text-muted-foreground"
                    >{viaLabel(
                      person.via,
                      [...rooms, ...audience.rooms],
                      t,
                    )}</span
                  ></span
                ><IconButton
                  size="icon-xs"
                  variant="ghost"
                  data-broadcast-exclude={person.email}
                  label={t("Tirar {name} da lista", {
                    name: person.name || person.email,
                  })}
                  onclick={() => exclude(person.email)}
                  ><Icon icon="user-minus-01" /></IconButton
                >
              </li>{/each}
            {#if preview.count > preview.recipients.length}<li
                class="px-2 py-1 text-xs text-muted-foreground"
              >
                {t("e mais {n}", {
                  n: preview.count - preview.recipients.length,
                })}
              </li>{/if}
          </ul>{/if}
        {#if preview && excludedSummary(preview, t)}<div
            data-broadcast-excluded
            class="flex flex-col gap-1 rounded-control bg-muted/50 px-2 py-1.5 text-xs text-muted-foreground"
          >
            <p class="m-0">{excludedSummary(preview, t)}</p>
            {#if preview.excluded.some((x) => x.reason !== "self")}<ul
                class="m-0 flex list-none flex-col gap-0.5 p-0"
              >
                {#each preview.excluded.filter((x) => x.reason !== "self") as person (person.email)}<li
                    class="flex items-center gap-2"
                  >
                    <span class="min-w-0 flex-1 truncate"
                      >{person.name || person.email} · {excludedLabel(
                        person.reason,
                        t,
                      )}</span
                    >{#if person.reason === "removed"}<Button
                        variant="ghost"
                        size="xs"
                        data-broadcast-restore={person.email}
                        onclick={() => restore(person.email)}
                        >{t("Desfazer")}</Button
                      >{/if}
                  </li>{/each}
              </ul>{/if}
          </div>{/if}
      </section>

      <div class="flex justify-end gap-2 border-t border-border pt-3">
        <Button variant="ghost" onclick={() => (open = false)}
          >{t("Cancelar")}</Button
        ><Button
          data-broadcast-next
          disabled={!preview || !count || over || previewBusy}
          onclick={() => (step = "write")}
          >{t("Escrever")}<Icon icon="arrow-right" /></Button
        >
      </div>
    {:else}
      <div class="flex flex-col gap-1.5">
        <Label for="broadcast-title">{t("Título")}</Label>
        <Input
          id="broadcast-title"
          bind:value={title}
          maxlength={BROADCAST_TITLE_MAX}
          disabled={!!sendAt || sending}
          placeholder={t("Ex.: Ligar o 2FA até sexta")}
        />
      </div>
      <div class="flex flex-col gap-1.5">
        <Label for="broadcast-body">{t("Mensagem")}</Label>
        <Textarea
          id="broadcast-body"
          bind:value={body}
          rows={5}
          maxlength={BROADCAST_BODY_MAX}
          disabled={!!sendAt || sending}
          placeholder={t("O que cada pessoa precisa saber ou fazer")}
        />
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <ToggleGroup
          type="single"
          variant="segmented"
          size="sm"
          aria-label={t("O que cada pessoa marca")}
          data-broadcast-mode={mode}
          disabled={!!sendAt || sending}
          bind:value={
            () => mode,
            (next) => {
              if (next === "done" || next === "ack") mode = next;
            }
          }
          ><ToggleGroupItem value="done" class="px-3 text-xs"
            >{t("Feito")}</ToggleGroupItem
          ><ToggleGroupItem value="ack" class="px-3 text-xs"
            >{t("Ciente")}</ToggleGroupItem
          ></ToggleGroup
        >
        <div class="flex items-center gap-1">
          <Popover bind:open={dueOpen}>
            <PopoverTrigger>
              {#snippet child({ props })}<Button
                  {...props}
                  variant="outline"
                  size="sm"
                  data-broadcast-due={due ?? ""}
                  disabled={!!sendAt || sending}
                  ><Icon icon="calendar" />{due
                    ? t("prazo {date}", { date: dueLabel(due, lang) })
                    : t("Prazo (opcional)")}</Button
                >{/snippet}
            </PopoverTrigger>
            <PopoverContent class="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={dueDate}
                locale={lang === "en" ? "en-US" : "pt-BR"}
                disabled={(date) => date.compare(first) < 0}
                onSelect={(picked) => {
                  due = picked ? picked.toString() : null;
                  dueOpen = false;
                }}
              />
            </PopoverContent>
          </Popover>
          {#if due}<IconButton
              size="icon-xs"
              variant="ghost"
              label={t("Tirar o prazo")}
              disabled={!!sendAt || sending}
              onclick={() => (due = null)}><Icon icon="x" /></IconButton
            >{/if}
        </div>
      </div>
      <p class="m-0 text-xs text-muted-foreground">
        {mode === "ack"
          ? t("Cada pessoa confirma com Ciente que leu.")
          : t("Cada pessoa marca Feito quando terminar.")}
        {t(
          "Cada uma recebe na DM com você e é avisada uma vez. As respostas ficam só entre vocês dois.",
        )}
      </p>
      {#if sendError}<p
          role="alert"
          class="m-0 text-xs text-destructive"
          data-broadcast-error
        >
          {sendError}
        </p>{/if}
      <div
        class="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3"
      >
        {#if sendAt}<span
            role="status"
            data-broadcast-undo
            class="mr-auto text-sm text-foreground"
            >{t("Enviando para {n} pessoas em {s} s", {
              n: count,
              s: left,
            })}</span
          ><Button variant="outline" onclick={stopCountdown}
            >{t("Desfazer")}</Button
          >{:else}<Button
            variant="ghost"
            disabled={sending}
            onclick={() => (step = "audience")}
            ><Icon icon="arrow-left" />{t("Voltar")}</Button
          ><Button
            data-broadcast-send
            disabled={!ready || sending}
            aria-busy={sending || undefined}
            onclick={startSend}
            >{#if sending}<Spinner class="size-4" />{/if}{count === 1
              ? t("Enviar para 1 pessoa")
              : t("Enviar para {n} pessoas", { n: count })}</Button
          >{/if}
      </div>
    {/if}
  </div>
</TitledDialog>
