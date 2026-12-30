<script lang="ts">
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { onMount, onDestroy, untrack } from "svelte";
  import { get } from "svelte/store";
  import { appInput } from "../../../shared/appArgs";
  import type { McpUiHostContext } from "@modelcontextprotocol/ext-apps/app-bridge";
  import type { AppsProps, AppBridgeModule } from "./types";
  import { APP_FILE_TIMEOUT, AppsFailure } from "./api";
  import { failureText, isRateLimited } from "../snackbar/model";
  import { snackbar } from "../snackbar/store";
  import { appIdentity, roomApps, signinUrl } from "./model";
  import type { RoomAppBridge } from "./bridge";
  import {
    createAppConsent,
    questionBeforeOpening,
    type AppQuestion,
  } from "./consent";
  import { createAppRequests } from "./requests";
  import { appDocumentAction } from "./documentAction";
  import { uploadMessage } from "./uploadMessage";
  import {
    createRoomAppTools,
    roomRead,
    roomTools,
    toolOutput,
    toolError,
  } from "./tools";
  import Button from "../../lib/studio/Button.svelte";
  import EmptyState from "../../lib/studio/EmptyState.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import {
    SANDBOX_PROXY_ATTRS,
    sandboxBase,
    sandboxOrigin,
  } from "./sandboxProxy";
  import { appDocumentFrameName } from "../../../shared/appDocumentProtocol";
  const frameName = appDocumentFrameName();
  let {
    props,
    inline = false,
    requireOpeningConsent = false,
  }: {
    props: AppsProps;
    inline?: boolean;
    requireOpeningConsent?: boolean;
  } = $props();
  const view = untrack(() => props.owner.state),
    requests = createAppRequests();
  let frame: HTMLIFrameElement | undefined = $state(),
    bridge: RoomAppBridge | null = null,
    protocol: AppBridgeModule | null = null,
    active = true,
    error = $state(""),
    loading = $state(true),
    declined = $state(false),
    signinNeeded = $state(false);
  const selected = untrack(() => get(props.owner.state).target),
    initialKey = untrack(() =>
      selected
        ? appIdentity(
            props.room,
            get(props.owner.state).connections || [],
            selected,
          )
        : null,
    ),
    revision = untrack(() => get(props.owner.state).frameRevision),
    chosen = untrack(() => get(props.owner.state).chosen),
    connection = untrack(() =>
      get(props.owner.state).connections?.find(
        (item) => item.id === selected?.connection,
      ),
    ),
    // As the question had it, so that no call carries a session that the person was not asked about.
    studio = !!connection?.studio_session,
    // Connection apps load through the sandbox proxy on *.apps.decocms.com; room apps (files) keep the opaque document host.
    proxied = !!selected && selected.connection !== "room";
  const room = () => get(props.owner.state).room;
  const current = () =>
    active &&
    props.current() &&
    props.owner.current() &&
    !!frame?.isConnected &&
    get(props.owner.state).frameRevision === revision &&
    !!selected &&
    get(props.owner.state).target?.connection === selected.connection &&
    get(props.owner.state).target?.tool === selected.tool &&
    !!room() &&
    appIdentity(
      room() || props.room,
      get(props.owner.state).connections || [],
      selected,
    ) === initialKey;
  const documentCurrent = () => current() && !!bridge?.active();
  // Signed out of the app's server: one calm empty state with the way in,
  // instead of the server's error, "Tentar de novo" and a bare link.
  const signin = $derived.by(() => {
    if (!signinNeeded || !selected || selected.connection === "room")
      return null;
    const connection = get(props.owner.state).connections?.find(
      (item) => item.id === selected.connection,
    );
    return {
      url: signinUrl(props.room.id, selected.connection),
      conn: connection?.title || selected.connection,
      // Whose account it is (e.g. studio.decocms.com): people read "entre" as deco.chat's own login otherwise.
      host: connection?.host || selected.connection,
    };
  });
  // A document marker is another person's content, not this reader's Open action.
  // This opening question deliberately precedes any private document capability.
  const openingConsent = createAppConsent(current),
    openingQuestion = openingConsent.question,
    consent = createAppConsent(documentCurrent),
    question = consent.question;
  const ask = consent.ask;
  function choose(intent: AppQuestion, answer: boolean) {
    if (!openingConsent.choose(intent, answer)) consent.choose(intent, answer);
  }
  const connected = (event: Event) =>
    current() &&
    event.currentTarget instanceof HTMLElement &&
    event.currentTarget.isConnected;
  function context(): McpUiHostContext {
    const rect = frame?.getBoundingClientRect(),
      dark =
        document.documentElement.dataset.theme === "dark" ||
        (document.documentElement.dataset.theme !== "light" &&
          matchMedia("(prefers-color-scheme: dark)").matches);
    return {
      theme: dark ? "dark" : "light",
      displayMode: inline ? "inline" : "fullscreen",
      availableDisplayModes: inline ? ["inline"] : ["fullscreen"],
      containerDimensions: {
        height: Math.round(rect?.height || 0),
        width: Math.round(rect?.width || 0),
      },
      locale: props.lang === "en" ? "en-US" : "pt-BR",
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      platform: matchMedia(MOBILE_QUERY).matches ? "mobile" : "web",
      user: { email: props.room.me, name: props.name(props.room.me) },
      room: { id: props.room.id, title: props.room.book.title },
    };
  }
  const callRemote = async (
    cid: string,
    name: string,
    args: unknown,
    studio: boolean,
    documentRequest = true,
  ) => {
    if (!current()) throw Error("App is no longer active");
    const operation = () =>
      requests
        .run((signal) => props.api.call(cid, name, args, signal, studio))
        .catch((error: unknown) => {
          if (error instanceof AppsFailure && error.accessDenied)
            props.owner.revoke();
          if (current() && error instanceof AppsFailure && error.signIn) {
            signinNeeded = true;
            props.owner.load();
          }
          // Too many calls (HTTP 429): the room's snackbar says so, not the app's "429 Too Many Requests".
          if (current() && isRateLimited(error)) snackbar.show("rate");
          throw error;
        });
    const result = documentRequest
      ? await appDocumentAction(current, () => bridge, operation)
      : { ok: true as const, value: await operation() };
    if (!result.ok || !current() || (documentRequest && !documentCurrent()))
      throw Error("App is no longer active");
    if (!protocol) throw Error("App bridge unavailable");
    return protocol.remoteToolResult(result.value.result);
  };
  const membershipError = (error: unknown): never => {
    if (error instanceof AppsFailure && error.accessDenied)
      props.owner.revoke();
    throw error;
  };
  const tools = createRoomAppTools({
    room: () => (documentCurrent() ? room() : null),
    current: documentCurrent,
    request: async (command) => {
      const result = await appDocumentAction(
        current,
        () => bridge,
        () => props.request(command),
      );
      return result.ok ? result.value : { ok: false, error: "disconnected" };
    },
    name: (email) => props.name(email),
    ask,
    connections: async () => {
      const result = await requests
        .run((signal) => props.api.list(signal))
        .catch(membershipError);
      return current() ? result.connections : [];
    },
    file: (fileId) =>
      requests
        .run((signal) => props.api.file(fileId, signal), APP_FILE_TIMEOUT)
        .catch(membershipError),
    call: callRemote,
    metric: (kind, roomOnly, days, filter) =>
      props.metric(kind, roomOnly, days, filter).catch((error: unknown) => {
        if (error instanceof AppsFailure && error.sessionDenied)
          props.owner.revoke();
        throw error;
      }),
    t: (text, vars) => props.t(text, vars),
  });
  async function start() {
    if (!frame || !selected || !initialKey) return;
    const isRoom = selected.connection === "room";
    try {
      const before = questionBeforeOpening(props.t, selected, connection, {
        always: inline || requireOpeningConsent,
        chosen,
      });
      if (before) {
        const allowed = await openingConsent.ask(before.what, before.detail);
        if (!current()) return;
        if (!allowed) {
          declined = true;
          loading = false;
          return;
        }
      }
      const loaded = await requests.run(
        props.loadBridge ?? (() => import("./bridge")),
      );
      if (!current()) return;
      protocol = loaded;
      const app = isRoom
        ? roomApps(props.room).find((app) => app.tool === selected.tool)
        : null;
      // An agent's upload: its message first, so the app's first read of the room has it (uploadMessage).
      if (app) {
        await uploadMessage(props.owner.state, app.file, (msg) =>
          props.request({ t: "older", thread: msg.thread, before: msg.id + 1 }),
        );
        if (!current()) return;
      }
      const ui = isRoom
        ? null
        : await requests.run((signal) =>
            props.api.ui(selected.connection, selected.tool, signal, studio),
          );
      if (!current()) return;
      const origin = ui
        ? sandboxOrigin(
            selected.connection,
            selected.tool,
            ui.domain,
            sandboxBase(),
          )
        : undefined;
      const tool = protocol.appToolInfo(ui?.tool, {
        name: selected.tool,
        title: app?.title || selected.tool,
        inputSchema: { type: "object" },
      });
      // Default args: only the keys the tool's inputSchema declares (all when it declares none).
      const input = appInput(selected.args, tool.inputSchema);
      const first = isRoom
        ? Promise.resolve(
            toolOutput(roomRead(room() || props.room, {}, props.name)),
          )
        : callRemote(
            selected.connection,
            selected.tool,
            input,
            studio,
            false,
          ).catch((error) =>
            toolError(error instanceof Error ? error.message : "Tool failed"),
          );
      bridge = protocol.createRoomAppBridge({
        frame,
        current,
        sandboxOrigin: origin,
        revoked: () => {
          if (!current()) return;
          requests.dispose();
          openingConsent.cancel();
          consent.cancel();
          loading = false;
          error = props.t("O app foi fechado.");
        },
        context: () => ({ ...context(), toolInfo: { tool } }),
        tools: isRoom ? roomTools : [],
        call: isRoom
          ? tools
          : (name, args) => callRemote(selected.connection, name, args, studio),
        message: (text) =>
          tools("deco_chat_post", { text, thread: props.thread }),
        compose: props.compose
          ? (draft) => {
              if (current()) props.compose?.(draft);
            }
          : undefined,
        ask,
        open: (url) => {
          if (current()) props.openLink(url);
        },
        first,
        input,
        contextText: isRoom
          ? undefined
          : async (text) => {
              await appDocumentAction(
                current,
                () => bridge,
                () =>
                  requests
                    .run((signal) =>
                      props.api.context(
                        selected.connection,
                        selected.tool,
                        text,
                        signal,
                      ),
                    )
                    .catch(membershipError),
              );
            },
        t: (text, vars) => props.t(text, vars),
      });
      await bridge.ready;
      if (!current()) return;
      if (isRoom && app)
        bridge.loadFile(
          `/api/books/${encodeURIComponent(props.room.id)}/files/${encodeURIComponent(app.file.id)}`,
        );
      else if (ui) bridge.loadHtml(ui.html, ui.csp);
      loading = false;
    } catch (failure) {
      if (failure instanceof AppsFailure && failure.accessDenied)
        props.owner.revoke();
      if (current()) {
        if (failure instanceof AppsFailure && failure.signIn)
          signinNeeded = true;
        loading = false;
        // Never the server's text (the warnings standard): it goes to the console.
        console.warn("app failed to load", failure);
        error = props.t(failureText(failure, "Não deu para abrir o app."));
      }
    }
  }
  onMount(() => {
    void start();
    const observer = new ResizeObserver(() => bridge?.update());
    if (frame) observer.observe(frame);
    return () => observer.disconnect();
  });
  $effect(() => {
    props.room;
    props.lang;
    bridge?.update();
  });
  onDestroy(() => {
    active = false;
    requests.dispose();
    bridge?.dispose();
    openingConsent.dispose();
    consent.dispose();
  });
</script>

<div data-app-frame class="flex min-h-0 flex-1 flex-col gap-2">
  {#if loading}<p role="status" class="p-3 text-sm text-muted-foreground">
      {props.t("Carregando…")}
    </p>{/if}
  {#snippet lockIcon()}<Icon icon="lock-01" />{/snippet}
  {#snippet signInLabel()}{props.t("Entrar")}{/snippet}
  {#if signin}<div role="alert" class="flex flex-1 items-center justify-center">
      <EmptyState
        icon={lockIcon}
        title={props.t("Entre pra abrir este app")}
        description={props.t(
          "{conn} pede que você entre com a sua conta do {host}. Depois o app abre aqui.",
          { conn: signin.conn, host: signin.host },
        )}
        buttonProps={{
          href: signin.url,
          children: signInLabel,
          onclick: (event: MouseEvent) => {
            if (!connected(event)) event.preventDefault();
          },
        }}
      />
    </div>
  {:else if error}<div
      role="alert"
      class="space-y-2 p-3 text-sm text-destructive-text"
    >
      <p>{error}</p>
      <Button
        variant="outline"
        onclick={(event) => {
          if (connected(event)) props.owner.reload();
        }}>{props.t("Tentar de novo")}</Button
      >
    </div>{/if}
  {#if declined}<div role="status" class="space-y-2 p-3">
      <p>{props.t("App não aberto.")}</p>
      <Button
        variant="outline"
        onclick={(event) => {
          if (connected(event)) props.owner.reload();
        }}>{props.t("Reabrir")}</Button
      >
    </div>{/if}
  {#if $openingQuestion || $question}{#key $openingQuestion || $question}<Snapshot
        value={($openingQuestion || $question)!}
      >
        {#snippet children(intent)}
          <section
            aria-label={props.t("Permissão do app")}
            class="space-y-2 rounded-control border border-border bg-card p-3"
            aria-live="polite"
          >
            <p class="text-sm">
              {props.t("Este app quer {what}, como você:", {
                what: intent.what,
              })}
            </p>
            <blockquote
              class="m-0 max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono text-xs"
            >
              {intent.detail}
            </blockquote>
            {#if intent.cut}<p class="text-xs text-muted-foreground">
                {props.t("O texto foi cortado. Só o começo aparece aqui.")}
              </p>{/if}
            <div class="flex gap-2">
              <Button
                variant="outline"
                onclick={(event) => {
                  if (connected(event)) choose(intent, false);
                }}>{props.t("Cancelar")}</Button
              ><Button
                onclick={(event) => {
                  if (connected(event)) choose(intent, true);
                }}>{props.t("Permitir")}</Button
              >
            </div>
          </section>{/snippet}</Snapshot
      >{/key}{/if}
  <iframe
    bind:this={frame}
    name={frameName}
    allow="autoplay; fullscreen"
    sandbox={proxied ? SANDBOX_PROXY_ATTRS : "allow-scripts allow-forms"}
    title={selected?.tool || "App"}
    class={inline
      ? "min-h-0 w-full flex-1 border-0 bg-background"
      : "min-h-80 w-full flex-1 border-0 bg-background"}
    hidden={!!signin || !!error || declined || !!$openingQuestion}
  ></iframe>
</div>
