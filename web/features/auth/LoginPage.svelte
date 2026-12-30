<script lang="ts">
  import { onMount, untrack } from "svelte";
  import type { AuthApi } from "./api";
  import type { AuthLanguage } from "./copy";
  import { authText, loginDetails, loginIssue } from "./copy";
  import { authContinuation } from "./navigation";
  import { createLoginSession } from "./session";
  import Button from "../../lib/studio/Button.svelte";
  import Card from "../../lib/studio/Card.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { buttonVariants } from "../../lib/studio/button";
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
  let details = $state(false);
  onMount(() => {
    void session.load();
    return () => session.dispose();
  });
  const next = $derived(authContinuation($view.context?.next ?? "/", origin));
  const start = $derived(`/auth/studio/start?next=${encodeURIComponent(next)}`);
  const step = $derived($view.context?.step);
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
    draggable="false"
    class="pointer-events-none absolute inset-y-0 right-0 -z-10 h-full w-auto max-w-none select-none"
  />
  <img
    src="/onboarding/dex.webp"
    alt=""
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
          class="size-12 dark:hidden"
        /><img
          src="/onboarding/logo-negative.png"
          alt=""
          width="48"
          height="48"
          class="hidden size-12 dark:block"
        /></a
      >
      <div class="flex flex-col gap-2">
        <h1 class="m-0 text-2xl leading-8 font-medium tracking-tight">
          {text("hello")}
        </h1>
        <p
          role={$view.loading ? "status" : undefined}
          class="m-0 text-base text-muted-foreground"
        >
          {$view.loading ? text("loading") : text("welcome")}
        </p>
      </div>
      {#if $view.loading}<Button
          disabled
          class="h-14 w-full rounded-full text-base">{text("deco")}</Button
        >{:else}<a
          class={buttonVariants({
            class: "h-14 w-full rounded-full text-base",
          })}
          href={start}>{text("deco")}</a
        >{/if}
    </Card>
    {#if $view.error}<div
        role="alert"
        data-login-error
        class="flex flex-col rounded-[20px] bg-[color-mix(in_oklab,var(--color-card),var(--color-destructive)_6%)] px-4 pt-4 pb-3 dark:bg-[color-mix(in_oklab,var(--color-card),var(--color-destructive)_14%)]"
      >
        <div class="flex items-center gap-2">
          <Icon
            icon="alert-triangle"
            size={22}
            class="shrink-0 self-start text-destructive-text"
          />
          <p class="m-0 min-w-0 flex-1 text-destructive-text">
            {loginIssue(lang, $view.error, step)}
          </p>
          {#if $view.context}<a
              class={buttonVariants({
                variant: "outline",
                size: "sm",
                class: "shrink-0 rounded-full",
              })}
              href={start}>{text("tryAgain")}</a
            >{:else}<Button
              variant="outline"
              size="sm"
              class="shrink-0 rounded-full"
              onclick={() => session.load()}>{text("tryAgain")}</Button
            >{/if}
        </div>
        {#if loginDetails($view.error, step)}<button
            type="button"
            aria-expanded={details}
            class="mt-1 ml-8 cursor-pointer self-start border-0 bg-transparent p-0 text-xs font-medium text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            onclick={() => (details = !details)}
            >{details ? text("hideDetails") : text("details")}</button
          >
          {#if details}<pre
              title={text("detailsHelp")}
              class="m-0 mt-2 ml-8 font-mono text-xs whitespace-pre-wrap break-words text-muted-foreground">{loginDetails(
                $view.error,
                step,
              )}</pre>{/if}{/if}
      </div>{/if}
  </div>
</main>
