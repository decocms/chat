<script lang="ts">
  import { untrack } from "svelte";
  import type { AuthApi } from "./api";
  import type { AuthLanguage } from "./copy";
  import { createApplicationCopy } from "../application/copy";
  import UnsentMessages from "../schedule/UnsentMessages.svelte";
  import { createAccessSession, type AccessView } from "./session";
  import AccessError from "./AccessError.svelte";
  import AccessState from "./AccessState.svelte";
  import AuthFrame from "./AuthFrame.svelte";
  import { createUnsent } from "./unsent.svelte";
  import { accessTitle, agentText } from "./words";
  let {
    api,
    id,
    auto,
    origin,
    lang,
    navigate,
    fileId,
  }: {
    api: AuthApi;
    id: string;
    auto: boolean;
    origin: string;
    lang: AuthLanguage;
    navigate: (url: string) => void;
    fileId?: string;
  } = $props();
  const session = untrack(() =>
      createAccessSession(
        api,
        id,
        fileId ? false : auto,
        navigate,
        undefined,
        fileId ? `#f${fileId}` : undefined,
      ),
    ),
    view = session.state;
  const roomURL = $derived(
    `/b/${encodeURIComponent(id)}${fileId ? `#f${fileId}` : ""}`,
  );
  const signedOutOfRoom = ({ signedOut, context }: AccessView) =>
    !signedOut && ["ask", "asked", "invited"].includes(context?.state ?? "");
  // You are signed in and out of this room: a message of yours that waited in it was not sent.
  const out = $derived(signedOutOfRoom(view.current));
  const unsent = createUnsent(() => ({ api, id, out }));
  const start = () => {
    void session.load();
    return () => session.dispose();
  };
  $effect(() => untrack(start));
  const context = $derived(view.current.context);
  const load = () => session.load();
  const ask = () => session.ask();
  const answer = (yes: boolean) => session.answer(yes);
</script>

<AuthFrame title={accessTitle(lang, context)}>
  {#if fileId}<p class="m-0 text-muted-foreground">
      {lang === "en"
        ? "Only room members can open this file. Sign in or ask for room access."
        : "Só quem está na sala abre este arquivo. Entre ou peça acesso à sala."}
    </p>{/if}
  <AccessState
    view={view.current}
    {lang}
    next={fileId ? roomURL : roomURL + "?pedir=1"}
    {ask}
    {answer}
  />
  {#if view.current.error}<AccessError view={view.current} {lang} {load} />{/if}
  {#if out}<UnsentMessages
      t={createApplicationCopy(lang)}
      items={unsent.items}
    />{/if}
  {#if context && context.state !== "missing"}<p
      class="m-0 break-words text-xs text-muted-foreground"
    >
      {agentText(lang, origin, origin + roomURL)}
    </p>{/if}
</AuthFrame>
