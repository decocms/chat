<script lang="ts">
  import { untrack } from "svelte";
  import { appDocumentFrameName } from "../../../shared/appDocumentProtocol";
  import Button from "../../lib/studio/Button.svelte";
  import { createAppFrame } from "./frame/appFrame.svelte";
  import AppPermission from "./frame/AppPermission.svelte";
  import SignInFirst from "./frame/SignInFirst.svelte";
  import { SANDBOX_PROXY_ATTRS } from "./sandboxProxy";
  import type { AppsProps } from "./types";
  /** An app in its sandbox, and what stands in its place: the question before it opens, the sign-in, a failure. */
  let {
    props,
    inline = false,
    requireOpeningConsent = false,
  }: {
    props: AppsProps;
    inline?: boolean;
    requireOpeningConsent?: boolean;
  } = $props();
  const frameName = appDocumentFrameName();
  const app = createAppFrame(
    () => props,
    // Read at each call, and followed by nothing: the frame belongs to the app that was open when it was made.
    () => props.owner.state.peek(),
    untrack(() => ({ inline, requireOpeningConsent })),
  );
  const { openingQuestion, question } = app;
  const asked = $derived(openingQuestion.current || question.current);
  const reopen = (event: Event) => {
    if (app.pressed(event)) props.owner.reload();
  };
</script>

<div data-app-frame class="flex min-h-0 flex-1 flex-col gap-2">
  {#if app.loading}<p role="status" class="p-3 text-sm text-muted-foreground">
      {props.t("Carregando…")}
    </p>{/if}
  {#if app.signIn}<SignInFirst
      {app}
      signIn={app.signIn}
      t={props.t}
    />{:else if app.error}<div
      role="alert"
      class="space-y-2 p-3 text-sm text-destructive-text"
    >
      <p>{app.error}</p>
      <Button variant="outline" onclick={reopen}
        >{props.t("Tentar de novo")}</Button
      >
    </div>{/if}
  {#if app.declined}<div role="status" class="space-y-2 p-3">
      <p>{props.t("App não aberto.")}</p>
      <Button variant="outline" onclick={reopen}>{props.t("Reabrir")}</Button>
    </div>{/if}
  {#if asked}{#key asked}<AppPermission
        {app}
        question={asked}
        t={props.t}
      />{/key}{/if}
  <iframe
    bind:this={app.frame}
    name={frameName}
    allow="autoplay; fullscreen"
    sandbox={app.proxied ? SANDBOX_PROXY_ATTRS : "allow-scripts allow-forms"}
    title={app.title}
    class={inline
      ? "min-h-0 w-full flex-1 border-0 bg-background"
      : "min-h-80 w-full flex-1 border-0 bg-background"}
    hidden={!!app.signIn ||
      !!app.error ||
      app.declined ||
      !!openingQuestion.current}
  ></iframe>
</div>
