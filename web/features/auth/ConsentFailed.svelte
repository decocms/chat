<script lang="ts" module>
  import { buttonVariants } from "../../lib/studio/button";

  const login = buttonVariants();
  const back = buttonVariants({ variant: "ghost" });
</script>

<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import { authIssue, authText, type AuthLanguage } from "./copy";
  import type { ConsentView } from "./session";

  /** The app's request did not open: sign in, or try again; and back to the app when it gave a safe address. */
  let {
    view,
    search,
    lang,
    load,
  }: {
    view: ConsentView;
    search: string;
    lang: AuthLanguage;
    load: () => void;
  } = $props();
</script>

<p role="alert" class="m-0 break-words text-destructive-text">
  {authIssue(lang, view.error, "Não deu para conectar o app.")}
</p>
{#if view.signedOut}<a
    class={login}
    href={`/login?next=${encodeURIComponent("/authorize" + search)}`}
    >{authText(lang, "login")}</a
  >{:else}<Button variant="outline" onclick={load}
    >{authText(lang, "retry")}</Button
  >{/if}{#if view.returnTo}<a class={back} href={view.returnTo}
    >{authText(lang, "return")}</a
  >{/if}
