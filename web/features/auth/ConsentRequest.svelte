<script lang="ts">
  import type { ConsentContext } from "../../../shared/schemas";
  import Button from "../../lib/studio/Button.svelte";
  import AuthLogoutForm from "./AuthLogoutForm.svelte";
  import { authText, type AuthLanguage } from "./copy";
  import { goesText, publisherText, signedAsText } from "./words";

  /** What an app asks for, in words, and the two answers. The answer is a real form POST with the request's handle. */
  let {
    context,
    search,
    lang,
  }: { context: ConsentContext; search: string; lang: AuthLanguage } = $props();
  let submitted = $state(false);
  let leaving = $state(false);
  const text = (key: Parameters<typeof authText>[1]) => authText(lang, key);
  const submit = (event: SubmitEvent) => {
    if (submitted || leaving) event.preventDefault();
    else submitted = true;
  };
  const leave = () => {
    leaving = true;
  };
</script>

<section class="flex flex-col gap-3">
  <p class="m-0 break-words text-muted-foreground">
    {signedAsText(lang, context)}
  </p>
  <ul class="m-0 flex list-disc flex-col gap-2 pl-5">
    <li>{text("rooms")}</li>
    <li>{text("read")}</li>
    {#if context.scope.includes("person")}<li class="text-foreground">
        {text("person")}
      </li>{:else}<li>{text("post")}</li>{/if}
  </ul>
</section>
<section
  class="flex flex-col gap-2 border-t border-border pt-5 text-muted-foreground"
>
  <p class="m-0">
    {text(context.scope.includes("person") ? "personCant" : "cant")}
  </p>
  <p class="m-0 break-words">
    {publisherText(lang, context)}
    {goesText(lang, context)}
  </p>
  <p class="m-0 break-words text-xs">
    {text("scope")}: {context.scope.join(", ")}
  </p>
</section>
{#if context.redirect_is_loopback}<p
    role="note"
    class="m-0 rounded-control border border-warning bg-warning/10 p-4 text-foreground"
  >
    {text("local")}
  </p>{/if}
<form
  method="post"
  action={`/authorize${search}`}
  aria-busy={submitted}
  class="grid grid-cols-2 gap-3"
  onsubmit={submit}
>
  <input type="hidden" name="handle" value={context.handle} />
  <Button
    type="submit"
    name="decision"
    value="deny"
    variant="outline"
    size="lg"
    aria-disabled={submitted || leaving}>{text("cancel")}</Button
  >
  <Button
    type="submit"
    name="decision"
    value="approve"
    size="lg"
    aria-disabled={submitted || leaving}>{text("allow")}</Button
  >
</form>
{#if submitted}<p role="status" class="m-0 text-muted-foreground">
    {text("waiting")}
  </p>{/if}
<div class="border-t border-border pt-5">
  <AuthLogoutForm
    next={`/authorize${search}`}
    {lang}
    blocked={submitted}
    onBegin={leave}
  />
</div>
