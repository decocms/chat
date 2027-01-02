<script lang="ts">
  import { untrack } from "svelte";
  import type { AuthApi } from "./api";
  import { authText, type AuthLanguage } from "./copy";
  import { createConsentSession } from "./session";
  import AuthFrame from "./AuthFrame.svelte";
  import ConsentFailed from "./ConsentFailed.svelte";
  import ConsentRequest from "./ConsentRequest.svelte";
  import { consentPending, consentTitle } from "./words";
  let {
    api,
    search,
    lang,
    initialFailure = false,
  }: {
    api: AuthApi;
    search: string;
    lang: AuthLanguage;
    initialFailure?: boolean;
  } = $props();
  const session = untrack(() =>
      createConsentSession(api, search, undefined, initialFailure),
    ),
    view = session.state;
  const load = () => session.load();
  const stop = () => session.dispose();
  const start = () => {
    // The person's answer failed: the page says so first, and "Tentar de novo" loads the request.
    if (initialFailure) return stop;
    void load();
    return stop;
  };
  $effect(() => untrack(start));
</script>

<AuthFrame title={consentTitle(lang, view.current)}>
  {#if consentPending(view.current)}<p role="status" class="sr-only">
      {authText(lang, "loading")}
    </p>
  {:else if view.current.context}<ConsentRequest
      context={view.current.context}
      {search}
      {lang}
    />
  {:else}<ConsentFailed view={view.current} {search} {lang} {load} />{/if}
</AuthFrame>
