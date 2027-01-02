<script lang="ts">
  import { untrack } from "svelte";
  import type { AuthApi } from "./api";
  import type { AuthLanguage } from "./copy";
  import { authText } from "./copy";
  import { authContinuation } from "./navigation";
  import LoginError from "./LoginError.svelte";
  import LoginWelcome from "./LoginWelcome.svelte";
  import { createLoginSession } from "./session";
  import Card from "../../lib/studio/Card.svelte";
  /** The login, as the deco.chat app's (decocms/chat-desktop#111, Figma tNgISoesMzGCkzxxg0seGE node 410-2087): the
   * deco green with the brand's bolt and Dex, a white card with the deco mark, "Boas-vindas ao deco.chat" and
   * "Entrar com a deco". Sign-in is with deco Studio: the button goes to /auth/studio/start, which sends the person
   * to Studio and back. A failed sign-in is a pill under the card: what happened in a person's words, "Tentar de
   * novo", and "Ver detalhes" for the raw error. */
  let {
    api,
    search,
    origin,
    lang,
  }: {
    api: AuthApi;
    search: string;
    origin: string;
    lang: AuthLanguage;
  } = $props();
  const session = untrack(() => createLoginSession(api, search)),
    view = session.state;
  const text = (key: Parameters<typeof authText>[1]) => authText(lang, key);
  /** "Ver detalhes" stays open when a new try fails too. */
  let details = $state.raw(false);
  const load = () => session.load();
  const start = () => {
    void load();
    return () => session.dispose();
  };
  $effect(() => untrack(start));
  const next = $derived(
    authContinuation(view.current.context?.next ?? "/", origin),
  );
  const studio = $derived(
    `/auth/studio/start?next=${encodeURIComponent(next)}`,
  );
</script>

<svelte:head><title>{text("login")} · deco.chat</title></svelte:head>
<main
  data-view="auth"
  data-login
  class="relative isolate flex min-h-dvh items-center justify-center overflow-hidden bg-brand-green-dark p-4 font-sans text-sm leading-6 text-foreground"
>
  <!-- The bolt at the right, as tall as the window; Dex at the bottom left, smaller on a short window. -->
  <img
    src="/onboarding/bolt.png"
    alt=""
    width="1477"
    height="1800"
    loading="eager"
    draggable="false"
    class="pointer-events-none absolute inset-y-0 right-0 -z-10 h-full w-auto max-w-none select-none"
  />
  <img
    src="/onboarding/dex.webp"
    alt=""
    width="1330"
    height="566"
    loading="eager"
    draggable="false"
    class="pointer-events-none absolute bottom-0 left-0 -z-10 h-[clamp(156px,31.4dvh,283px)] w-auto max-w-none select-none"
  />
  <div class="flex w-full max-w-130 flex-col gap-2">
    <Card size="flush" class="gap-10 rounded-3xl px-10 py-16 shadow-lg">
      <!-- The positive mark on the white card, the negative one on the dark card. -->
      <a
        href="/"
        aria-label="deco.chat"
        class="self-start rounded-control focus-visible:outline-2 focus-visible:outline-ring"
        ><img
          src="/onboarding/logo.png"
          alt=""
          width="48"
          height="48"
          loading="eager"
          class="size-12 dark:hidden"
        /><img
          src="/onboarding/logo-negative.png"
          alt=""
          width="48"
          height="48"
          loading="eager"
          class="hidden size-12 dark:block"
        /></a
      >
      <LoginWelcome loading={view.current.loading} start={studio} {lang} />
    </Card>
    {#if view.current.error}<LoginError
        bind:details
        view={view.current}
        start={studio}
        {lang}
        {load}
      />{/if}
  </div>
</main>
