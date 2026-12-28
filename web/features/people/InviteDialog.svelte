<script lang="ts">
  import { errorText } from "../snackbar/errors";
  import Avatar from "../../lib/components/Avatar.svelte";
  import { onDestroy, tick, untrack } from "svelte";
  import { get } from "svelte/store";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import { registerDialog } from "../../lib/studio/dialogController";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Separator from "../../lib/studio/Separator.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { cn } from "../../lib/studio/utils";
  import { studioType } from "../../lib/components/type";
  import { closedRoom, corporateDomain } from "../../../shared/dm";
  import { confirmsRoomName } from "../../../shared/privateRoom";
  import OpenToCompany from "./OpenToCompany.svelte";
  import OpenToOrg from "./OpenToOrg.svelte";
  import { ORGS_PREVIEW } from "../orgs/flag";
  import { createPeopleRequest, type PeopleRequest } from "./api";
  import {
    canRemove,
    inviteIssue,
    inviteMessage,
    inviteSuggestions,
    isEmail,
    peopleModel,
    splitEmails,
    suggestionState,
    type PeopleRoom,
  } from "./model";
  import { createPeopleSession } from "./session";
  /**
   * "Convidar pessoas" as a modal, like Discord's (Pamela, deco.chat thread 9fea5a73): many emails as chips,
   * suggestions from the people you share rooms with, the room's link and "Aberta pra @domínio", and the invites
   * that wait, with copiar / reenviar / cancelar. Each email is one POST /api/books/:id/members, as before.
   */
  let {
    open = $bindable(false),
    room,
    friends = [],
    vb,
    request,
    returnFocus,
  }: {
    open?: boolean;
    room: PeopleRoom;
    /** People you already share rooms with (`/api/me` people): the suggestions. */
    friends?: readonly string[];
    vb: {
      t: (text: string, vars?: Record<string, string | number>) => string;
      name: (email: string) => string;
      avatarVersion: (email: string) => number | null | undefined;
      /** The room's notice at the foot of the screen, for "Convite enviado". */
      notice?: (text: string) => void;
    };
    request?: PeopleRequest;
    returnFocus?: () => HTMLElement | null;
  } = $props();
  const t = (text: string, vars?: Record<string, string | number>) =>
    vb.t(text, vars);
  const session = untrack(() => createPeopleSession(room.id));
  const http = untrack(() => createPeopleRequest(room.id));
  const view = session.state;
  $effect(() => session.sync(room));
  let alive = true;
  onDestroy(() => {
    alive = false;
    session.dispose();
  });
  $effect(() => {
    if (open)
      return registerDialog(() => {
        open = false;
      });
  });
  const label = (email: string) => room.names?.[email] || vb.name(email);
  const named = (email: string) => label(email) !== email;
  /** A Sala privada (shared/privateRoom.ts): only its owner invites, after a step that says the person reads the
   *  whole history and asks for the room's name; it never opens to a company or an organization. */
  const priv = $derived(!!room.book.private);
  const ownerOnly = $derived(priv && room.me !== room.book.owner);
  const domain = $derived(
    priv || closedRoom(room.id) || !room.members.includes(room.me)
      ? null
      : corporateDomain(room.me),
  );
  /** A member of an open-able room: "Aberta para membros da organização" shows when the room has an organization.
   *  Only with ?preview=orgs (web/features/orgs/flag.ts). */
  const inRoom = $derived(
    ORGS_PREVIEW &&
      !priv &&
      !closedRoom(room.id) &&
      room.members.includes(room.me),
  );
  const origin = typeof location === "undefined" ? "" : location.origin;
  const link = $derived(`${origin}/b/${room.id}`);
  const invited = $derived(peopleModel(room, []).invited);

  let picked = $state<string[]>([]),
    query = $state(""),
    active = $state(0),
    listOpen = $state(false),
    sending = $state(false),
    failures = $state<Record<string, string>>({}),
    linkCopied = $state(false),
    confirming = $state<string | null>(null),
    input = $state<HTMLInputElement | null>(null),
    /** Sala privada: the confirmation step is on screen, and the name typed in it. */
    reviewing = $state(false),
    typedName = $state(""),
    nameInput = $state<HTMLInputElement | null>(null);
  const nameOk = $derived(confirmsRoomName(typedName, room.book.title ?? ""));

  // Closing forgets what was typed; the pending invites stay (they are the room's).
  $effect(() => {
    if (!open)
      untrack(() => {
        picked = [];
        query = "";
        listOpen = false;
        failures = {};
        confirming = null;
        linkCopied = false;
        reviewing = false;
        typedName = "";
      });
  });

  const issueOf = (email: string) => {
    const issue = inviteIssue(room, email);
    return issue === "invalid"
      ? t("Email inválido")
      : issue === "member"
        ? t("Já está na sala")
        : null;
  };
  /** Never the server's text (snackbar/errors.ts): a known issue, else "Convite não enviado.". */
  const issueText = (issue: string) =>
    issue === "invalid-email"
      ? t("Email inválido.")
      : issue === "already-member"
        ? t("Esta pessoa já está na sala.")
        : issue === "unconfirmed"
          ? t("Não sabemos se deu certo. Confira.")
          : t(errorText(issue, "Convite não enviado."));
  const bad = $derived(picked.filter((email) => issueOf(email)));
  const ready = $derived(picked.filter((email) => !issueOf(email)));

  type Option = {
    email: string;
    state: "member" | "invited" | null;
    typed: boolean;
  };
  const typed = $derived(query.trim().toLowerCase());
  const options = $derived.by((): Option[] => {
    const found: Option[] = inviteSuggestions(
      friends,
      typed,
      picked,
      label,
    ).map((email) => ({
      email,
      state: suggestionState(room, email),
      typed: false,
    }));
    if (isEmail(typed) && !friends.includes(typed) && !picked.includes(typed))
      found.push({ email: typed, state: null, typed: true });
    return found;
  });
  $effect(() => {
    if (active >= options.length) active = Math.max(0, options.length - 1);
  });

  function add(emails: string[]) {
    const next = emails.filter((email) => !picked.includes(email));
    if (next.length) picked = [...picked, ...next];
    for (const email of next) delete failures[email];
    query = "";
    listOpen = false;
    active = 0;
  }
  function removeChip(email: string) {
    picked = picked.filter((item) => item !== email);
    delete failures[email];
    input?.focus();
  }
  function choose(option: Option | undefined) {
    if (!option || option.state) return;
    add([option.email]);
    input?.focus();
  }
  function oninput() {
    // A pasted list ("a@x.com, b@y.com") or a separator after an email: chips at once.
    if (/[\s,;]/.test(query) && query.includes("@")) {
      add(splitEmails(query));
      return;
    }
    active = 0;
    listOpen = !!typed;
  }
  function onkeydown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" && listOpen && options.length) {
      event.preventDefault();
      active = Math.min(active + 1, options.length - 1);
    } else if (event.key === "ArrowUp" && listOpen && options.length) {
      event.preventDefault();
      active = Math.max(active - 1, 0);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const option = listOpen ? options[active] : undefined;
      if (option && !option.state) choose(option);
      else if (typed) add(splitEmails(query));
      else if (canSend) void send();
    } else if (event.key === "Backspace" && !query && picked.length) {
      removeChip(picked[picked.length - 1]!);
    } else if (event.key === "Escape" && listOpen) {
      // Esc closes the suggestions first, then the modal.
      event.stopPropagation();
      listOpen = false;
    }
  }
  const canSend = $derived(
    !sending && !ownerOnly && ready.length > 0 && bad.length === 0,
  );
  async function send() {
    if (!canSend) return;
    // A Sala privada: first the step that confirms who comes in, then the invites with the typed name.
    if (priv && !reviewing) {
      reviewing = true;
      typedName = "";
      await tick();
      nameInput?.focus();
      return;
    }
    if (priv && !nameOk) return;
    const emails = [...ready];
    const confirm = priv ? typedName : undefined;
    const send = request || http;
    sending = true;
    failures = {};
    const results = await Promise.all(
      emails.map((email) =>
        session.mutate(
          room.pending?.includes(email) ? "resend" : "invite",
          email,
          (action, who) => send(action, who, confirm),
        ),
      ),
    );
    reviewing = false;
    // The room changed (or the panel left) while the invites went out: nothing here to update.
    if (!alive) return;
    sending = false;
    const issues = get(view).issues;
    const failed = emails.filter((_, index) => !results[index]);
    const sent = emails.filter((_, index) => results[index]);
    if (!failed.length) {
      vb.notice?.(
        sent.length === 1
          ? t("Convite enviado para {name}", { name: label(sent[0]!) })
          : t("{n} convites enviados", { n: sent.length }),
      );
      open = false;
      return;
    }
    failures = Object.fromEntries(
      failed.map((email) => [email, issueText(issues[email] ?? "")]),
    );
    picked = picked.filter((email) => failed.includes(email));
    if (sent.length)
      vb.notice?.(
        sent.length === 1
          ? t("Convite enviado para {name}", { name: label(sent[0]!) })
          : t("{n} convites enviados", { n: sent.length }),
      );
    await tick();
    input?.focus();
  }
  const failedCount = $derived(Object.keys(failures).length);
  const hint = $derived(
    bad.length === 1
      ? {
          error: true,
          text: t("{email}: {issue}.", {
            email: bad[0]!,
            issue: (issueOf(bad[0]!) ?? "").toLowerCase(),
          }),
        }
      : bad.length > 1
        ? {
            error: true,
            text: t("{n} emails com problema.", { n: bad.length }),
          }
        : picked.some((email) => !friends.includes(email))
          ? {
              error: false,
              text: t(
                "Quem ainda não usa o deco.chat recebe o convite por email e cria a conta ao entrar.",
              ),
            }
          : {
              error: false,
              text: friends.length
                ? t(
                    "Sugestões: pessoas com quem você já divide salas. Cole uma lista de emails de uma vez.",
                  )
                : t("Cole uma lista de emails de uma vez."),
            },
  );
  async function copyLink() {
    try {
      await navigator.clipboard?.writeText(link);
      linkCopied = true;
      setTimeout(() => (linkCopied = false), 1600);
    } catch {
      linkCopied = false;
    }
  }
  function copyInvite(email: string) {
    const text = inviteMessage(room, email, origin, vb.t);
    void session.copy(
      email,
      () =>
        navigator.clipboard?.writeText(text) ??
        Promise.reject(new Error("clipboard unavailable")),
    );
  }
  async function cancelInvite(email: string) {
    if (await session.mutate("remove", email, request || http))
      confirming = null;
  }
  const ids = $props.id();
</script>

<Dialog bind:open>
  <DialogContent
    closeLabel={t("Fechar")}
    preventScroll={false}
    preventOverflowTextSelection={false}
    data-invite-dialog
    onOpenAutoFocus={(event) => {
      event.preventDefault();
      input?.focus();
    }}
    onCloseAutoFocus={(event) => {
      const target = returnFocus?.();
      if (target?.isConnected) {
        event.preventDefault();
        target.focus();
      }
    }}
    onEscapeKeydown={(event) => {
      if (listOpen) {
        event.preventDefault();
        listOpen = false;
      }
    }}
    class={cn(
      studioType,
      "flex max-h-[calc(100dvh-3rem)] flex-col gap-0 p-0 text-sm text-foreground md:max-w-[32.5rem]",
    )}
  >
    <DialogHeader class="px-5 pt-5 pr-12 pb-1 text-left">
      <DialogTitle class="text-base font-semibold"
        >{t("Convidar para #{room}", { room: room.book.title })}</DialogTitle
      >
      <DialogDescription class="text-sm text-muted-foreground"
        >{t(
          "Quem você convidar recebe um email e entra na sala com um clique.",
        )}</DialogDescription
      >
    </DialogHeader>
    <div class="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pt-3 pb-1">
      {#if reviewing}<div
          data-private-invite-confirm
          class="flex flex-col gap-3"
        >
          <div
            role="alert"
            class="flex gap-2.5 rounded-lg bg-warning/10 px-3 py-2.5 text-foreground"
          >
            <Icon
              icon="alert-triangle"
              size={16}
              class="mt-0.5 shrink-0 text-warning"
            />
            <div class="min-w-0">
              <p class="m-0 font-medium">
                {ready.length === 1
                  ? t("{name} vai ler todo o histórico desta sala privada.", {
                      name: label(ready[0]!),
                    })
                  : t(
                      "{n} pessoas vão ler todo o histórico desta sala privada.",
                      { n: ready.length },
                    )}
              </p>
              <p class="m-0 text-muted-foreground">
                {t(
                  "Mensagens, threads, doc e arquivos, desde o começo. Todos na sala veem quem entrou e quem convidou.",
                )}
              </p>
            </div>
          </div>
          <ul
            class="m-0 flex list-none flex-col gap-1 p-0"
            data-private-invite-people
          >
            {#each ready as email (email)}<li
                class="flex min-h-9 items-center gap-2.5"
              >
                <Avatar
                  subject={{
                    kind: "person",
                    email,
                    version: vb.avatarVersion(email),
                  }}
                  size="xs"
                /><span class="min-w-0 flex-1 truncate">{label(email)}</span
                >{#if named(email)}<span
                    class="truncate text-xs text-muted-foreground">{email}</span
                  >{/if}
              </li>{/each}
          </ul>
          <div>
            <label
              for={`${ids}-name`}
              class="mb-1.5 block text-xs font-semibold text-muted-foreground"
              >{t("Digite “{room}” para confirmar", {
                room: room.book.title ?? "",
              })}</label
            >
            <input
              bind:this={nameInput}
              bind:value={typedName}
              id={`${ids}-name`}
              data-private-invite-name
              type="text"
              autocomplete="off"
              spellcheck={false}
              disabled={sending}
              class="h-9 w-full rounded-lg border border-input bg-card px-3 font-sans text-sm text-foreground outline-none placeholder:text-subtle-foreground focus:border-foreground focus:ring-3 focus:ring-foreground/10"
              onkeydown={(event) => {
                if (event.key === "Enter" && !event.isComposing) {
                  event.preventDefault();
                  if (nameOk) void send();
                }
              }}
            />
          </div>
        </div>{:else}
        {#if ownerOnly}<div
            data-private-owner-only
            class="flex gap-2.5 rounded-lg bg-muted px-3 py-2.5 text-muted-foreground"
          >
            <Icon icon="lock-01" size={16} class="mt-0.5 shrink-0" />
            <p class="m-0">
              {t("Esta é uma sala privada: só o dono convida pessoas.")}
            </p>
          </div>{/if}
        {#if failedCount}<div
            role="alert"
            data-invite-failures
            class="flex gap-2.5 rounded-lg bg-destructive/10 px-3 py-2.5 text-destructive-text"
          >
            <Icon icon="alert-circle" size={16} class="mt-0.5 shrink-0" />
            <div class="min-w-0">
              <p class="m-0 font-medium">
                {failedCount === 1
                  ? t("Convite não enviado.")
                  : t("{n} convites não enviados.", { n: failedCount })}
              </p>
              {#each Object.entries(failures) as [email, reason] (email)}<p
                  class="m-0 break-words"
                  data-invite-failure={email}
                >
                  {email}: {reason}
                </p>{/each}
            </div>
          </div>{/if}

        {#if !ownerOnly}<div>
            <label
              for={`${ids}-q`}
              class="mb-1.5 block text-xs font-semibold text-muted-foreground"
              >{t("Pessoas")}</label
            >
            <div class="relative">
              <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
              <div
                data-invite-field
                class={cn(
                  "flex min-h-11 cursor-text flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card px-2 py-1.5 transition-[border-color,box-shadow] focus-within:border-foreground focus-within:ring-3 focus-within:ring-foreground/10",
                  bad.length &&
                    "border-destructive focus-within:border-destructive",
                )}
                onclick={(event) => {
                  if (event.target === event.currentTarget) input?.focus();
                }}
              >
                {#each picked as email (email)}{@const issue =
                    issueOf(email)}<span
                    data-invite-chip={email}
                    data-invite-chip-issue={issue ? "" : undefined}
                    title={issue || email}
                    class={cn(
                      "inline-flex h-7 max-w-full items-center gap-1.5 rounded-full bg-muted pr-1 pl-0.5 text-[0.8125rem]",
                      issue && "bg-destructive/10 text-destructive-text",
                    )}
                    ><Avatar
                      subject={{
                        kind: "person",
                        email,
                        version: vb.avatarVersion(email),
                      }}
                      size="xs"
                      class="size-5.5"
                    /><span class="truncate"
                      >{friends.includes(email) ? label(email) : email}</span
                    ><button
                      type="button"
                      aria-label={t("Remover {email}", { email })}
                      disabled={sending}
                      class="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-muted-foreground hover:bg-border hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid disabled:cursor-not-allowed"
                      onclick={() => removeChip(email)}
                      ><Icon icon="x" class="size-3" /></button
                    ></span
                  >{/each}
                <input
                  bind:this={input}
                  bind:value={query}
                  id={`${ids}-q`}
                  data-invite-input
                  type="text"
                  inputmode="email"
                  placeholder={picked.length
                    ? ""
                    : t("Nome ou email — separe vários com vírgula")}
                  autocomplete="off"
                  autocapitalize="none"
                  spellcheck={false}
                  role="combobox"
                  aria-expanded={listOpen}
                  aria-controls={`${ids}-list`}
                  aria-activedescendant={listOpen && options[active]
                    ? `${ids}-opt-${active}`
                    : undefined}
                  disabled={sending}
                  class="h-7 min-w-36 flex-1 border-0 bg-transparent px-1 font-sans text-sm text-foreground outline-none placeholder:text-subtle-foreground"
                  {oninput}
                  {onkeydown}
                  onblur={() => (listOpen = false)}
                />
              </div>
              {#if listOpen}<div
                  id={`${ids}-list`}
                  role="listbox"
                  data-invite-suggestions
                  class="absolute inset-x-0 top-full z-10 mt-1 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md"
                >
                  {#each options as option, index (option.email)}<!-- svelte-ignore a11y_click_events_have_key_events -->
                    <div
                      id={`${ids}-opt-${index}`}
                      role="option"
                      tabindex="-1"
                      aria-selected={index === active}
                      aria-disabled={option.state ? true : undefined}
                      data-invite-option={option.email}
                      class={cn(
                        "flex h-11 items-center gap-2.5 rounded-md px-2",
                        option.state
                          ? "cursor-default opacity-45"
                          : "cursor-pointer aria-selected:bg-accent",
                      )}
                      onmousedown={(event) => {
                        event.preventDefault();
                        choose(option);
                      }}
                    >
                      {#if option.typed}<span
                          class="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
                          ><Icon icon="mail-01" size={14} /></span
                        ><span class="min-w-0 flex-1 truncate"
                          >{t("Convidar {email} por email", {
                            email: option.email,
                          })}</span
                        >{:else}<Avatar
                          subject={{
                            kind: "person",
                            email: option.email,
                            version: vb.avatarVersion(option.email),
                          }}
                          size="xs"
                        /><span class="min-w-0 flex-1"
                          ><span class="block truncate"
                            >{label(option.email)}</span
                          >{#if named(option.email)}<span
                              class="block truncate text-xs text-muted-foreground"
                              >{option.email}</span
                            >{/if}</span
                        >{/if}
                      <span
                        class="ml-auto shrink-0 text-xs text-subtle-foreground"
                        >{option.state === "member"
                          ? t("já está na sala")
                          : option.state === "invited"
                            ? t("já convidado")
                            : index === active
                              ? t("Enter")
                              : ""}</span
                      >
                    </div>{:else}<div
                      class="px-2 py-2 text-sm text-muted-foreground"
                      data-invite-empty
                    >
                      {t("Ninguém com “{q}”.", { q: query.trim() })}
                      <span class="block text-xs"
                        >{t(
                          "Digite o email completo para convidar quem ainda não usa o deco.chat.",
                        )}</span
                      >
                    </div>{/each}
                </div>{/if}
            </div>
            <p
              data-invite-hint
              class={cn(
                "m-0 mt-1.5 text-xs",
                hint.error ? "text-destructive-text" : "text-muted-foreground",
              )}
            >
              {hint.text}
            </p>
          </div>

          <Separator />{/if}

        <div>
          <p
            class="m-0 mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"
          >
            <Icon icon="link-01" size={14} />{t("Ou mande o link da sala")}
          </p>
          <div
            class="flex items-center gap-2 rounded-lg border border-border bg-muted py-1 pr-1 pl-3"
          >
            <code
              data-invite-link
              class="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground"
              >{link}</code
            >
            <Button
              variant="secondary"
              size="xs"
              data-invite-copy-link
              onclick={() => void copyLink()}
              ><Icon icon={linkCopied ? "check" : "copy-01"} />{linkCopied
                ? t("Copiado!")
                : t("Copiar link")}</Button
            >
          </div>
          {#if domain}<OpenToCompany
              roomId={room.id}
              {domain}
              {t}
              explain
              class="mt-2 px-0.5"
            />{/if}
          {#if inRoom}<OpenToOrg
              roomId={room.id}
              {t}
              explain
              class="mt-2 px-0.5"
            />{/if}
        </div>

        <Separator />

        <div data-invite-pending>
          <p class="m-0 mb-1.5 text-xs font-semibold text-muted-foreground">
            {t("Convites pendentes · {n}", { n: invited.length })}
          </p>
          {#each invited as email (email)}
            {@const declined =
              !room.pending?.includes(email) &&
              !!room.declined?.includes(email)}
            {@const busy = !!$view.pending[email]}
            <div
              data-invite-row={email}
              class="group/invite flex min-h-10 items-center gap-2.5 rounded-lg pr-1 pl-0.5 hover:bg-accent focus-within:bg-accent"
            >
              <Avatar
                subject={{
                  kind: "person",
                  email,
                  version: vb.avatarVersion(email),
                }}
                size="xs"
              />
              <span class="min-w-0 flex-1">
                <span class="block truncate">{label(email)}</span>
                {#if named(email)}<span
                    class="block truncate text-xs text-muted-foreground"
                    >{email}</span
                  >{/if}
              </span>
              {#if confirming === email}
                <Button
                  variant="destructive"
                  size="xs"
                  data-invite-cancel-confirm={email}
                  disabled={busy}
                  aria-busy={busy || undefined}
                  onclick={() => void cancelInvite(email)}
                  >{#if busy}<Spinner size="xs" />{/if}{t(
                    "Cancelar convite",
                  )}</Button
                >
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={busy}
                  onclick={() => (confirming = null)}>{t("Manter")}</Button
                >
              {:else}
                <Badge
                  variant="muted"
                  data-invite-state={declined ? "declined" : "waiting"}
                  class={declined ? "text-destructive-text" : undefined}
                  >{declined ? t("recusou") : t("aguardando")}</Badge
                >
                <span
                  class="hidden items-center gap-0.5 group-hover/invite:inline-flex group-focus-within/invite:inline-flex [@media(hover:none)]:inline-flex"
                >
                  {#if !declined && !priv}<Button
                      variant="ghost"
                      size="xs"
                      class="px-1.5"
                      data-copyinv={email}
                      title={t(
                        "Copiar a mensagem de convite (link da sala + setup do agent) para mandar no WhatsApp",
                      )}
                      onclick={() => copyInvite(email)}
                      >{$view.clipboard?.email === email &&
                      $view.clipboard.status === "copied"
                        ? t("copiado!")
                        : t("copiar")}</Button
                    ><Button
                      variant="ghost"
                      size="xs"
                      class="px-1.5"
                      data-resend={email}
                      disabled={busy}
                      aria-busy={busy || undefined}
                      onclick={() => {
                        void session.mutate("resend", email, request || http);
                      }}
                      >{#if busy && $view.pending[email] === "resend"}<Spinner
                          size="xs"
                        />{/if}{t("reenviar")}</Button
                    >{/if}
                  {#if canRemove(room, email)}<IconButton
                      variant="ghost-destructive"
                      size="icon-xs"
                      data-remove={email}
                      label={t("Cancelar convite de {email}", { email })}
                      disabled={busy}
                      onclick={() => (confirming = email)}
                      ><Icon icon="x" /></IconButton
                    >{/if}
                </span>
              {/if}
            </div>
            {#if $view.issues[email]}<p
                role="alert"
                class="m-0 px-1 pb-1 text-xs break-words text-destructive-text"
              >
                {issueText($view.issues[email])}
              </p>{/if}
            {#if $view.clipboard?.email === email && $view.clipboard.status === "failed"}<p
                role="alert"
                class="m-0 px-1 pb-1 text-xs text-destructive-text"
              >
                {t("Não deu para copiar.")}
              </p>{/if}
          {:else}<div
              data-invite-pending-empty
              class="flex items-center gap-2.5 rounded-lg border border-dashed border-border px-3 py-2.5 text-muted-foreground"
            >
              <Icon icon="mail-01" size={16} class="shrink-0" />{t(
                "Nenhum convite pendente. Quem você convidar aparece aqui até aceitar.",
              )}
            </div>{/each}
        </div>
      {/if}
    </div>
    <div
      class="mt-3 flex items-center gap-2 border-t border-border px-5 pt-3.5 pb-4.5"
    >
      <span class="min-w-0 flex-1 truncate text-xs text-muted-foreground"
        >{ready.length === 0
          ? t("Nenhuma pessoa selecionada")
          : ready.length === 1
            ? t("1 pessoa selecionada")
            : t("{n} pessoas selecionadas", { n: ready.length })}</span
      >
      <Button
        variant="ghost"
        disabled={sending}
        onclick={() => {
          if (reviewing) {
            reviewing = false;
            void tick().then(() => input?.focus());
          } else open = false;
        }}>{reviewing ? t("Voltar") : t("Cancelar")}</Button
      >
      <Button
        data-invite-send
        disabled={!canSend || (reviewing && !nameOk)}
        aria-busy={sending || undefined}
        onclick={() => void send()}
        >{#if sending}<Spinner size="xs" />{t(
            "Enviando…",
          )}{:else if reviewing}{t(
            "Confirmar convite",
          )}{:else if failedCount}{t(
            "Tentar de novo",
          )}{:else if ready.length > 1}{t("Enviar {n} convites", {
            n: ready.length,
          })}{:else}{t("Enviar convites")}{/if}</Button
      >
    </div>
  </DialogContent>
</Dialog>
