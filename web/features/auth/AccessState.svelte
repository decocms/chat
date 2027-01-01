<script lang="ts" module>
  import { buttonVariants } from "../../lib/studio/button";

  const link = buttonVariants();
</script>

<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import AccessInvite from "./AccessInvite.svelte";
  import { authText, type AuthLanguage } from "./copy";
  import type { AccessView } from "./session";
  import { signedText } from "./words";

  /** Where you are with the room: loading, no such room, signed out, asking, invited, or waiting for an answer. */
  let {
    view,
    lang,
    next,
    ask,
    answer,
  }: {
    view: AccessView;
    lang: AuthLanguage;
    /** Where the sign-in comes back to. */
    next: string;
    ask: () => void;
    answer: (yes: boolean) => void;
  } = $props();
  const text = (key: Parameters<typeof authText>[1]) => authText(lang, key);
</script>

{#if view.loading && !view.context}<p
    role="status"
    class="m-0 text-muted-foreground"
  >
    {text("loading")}
  </p>
{:else if view.context?.state === "missing"}<p
    class="m-0 text-muted-foreground"
  >
    {text("missingBody")}
  </p>
  <a class={link} href="/">{text("open")}</a>
{:else if view.context?.state === "out" || view.signedOut}<p
    class="m-0 text-muted-foreground"
  >
    {text("closed")}
  </p>
  <a class={link} href={`/login?next=${encodeURIComponent(next)}`}
    >{text("signinAsk")}</a
  >
{:else if view.context?.state === "ask"}<p
    class="m-0 break-words text-muted-foreground"
  >
    {signedText(lang, view.context)}
  </p>
  <Button disabled={view.busy} aria-busy={view.busy || undefined} onclick={ask}
    >{#if view.busy}<Spinner size="xs" />{/if}{text("ask")}</Button
  >
{:else if view.context?.state === "invited"}<AccessInvite
    {view}
    context={view.context}
    {lang}
    {answer}
  />
{:else if view.context?.state === "asked"}<p
    role="status"
    class="m-0 text-foreground"
  >
    ✓ {text("asked")}
  </p>
  <p class="m-0 text-muted-foreground">{text("askedBody")}</p>{/if}
