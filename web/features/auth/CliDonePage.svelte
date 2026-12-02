<script lang="ts">
  import AuthFrame from "./AuthFrame.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  /** The CLI's sign-in landed (`deco-chat login`): the terminal has its session, this tab can close (Gui #7971). */
  let { lang, ok }: { lang: "en" | "pt"; ok: boolean } = $props();
  const copy = {
    en: {
      ok: "You're connected",
      okBody:
        "deco.chat is signed in on this computer. Close this tab and go back to the terminal: your Claude can now work in your rooms.",
      fail: "Sign-in did not finish",
      failBody: "Go back to the terminal and run deco-chat login again.",
      open: "Open deco.chat",
    },
    pt: {
      ok: "Tudo certo, conectado",
      okBody:
        "O deco.chat está conectado neste computador. Pode fechar esta aba e voltar ao terminal: o seu Claude já pode trabalhar nas suas salas.",
      fail: "O login não terminou",
      failBody: "Volte ao terminal e rode deco-chat login de novo.",
      open: "Abrir o deco.chat",
    },
  } as const;
  const t = $derived(copy[lang]);
</script>

<AuthFrame title={ok ? t.ok : t.fail}>
  <div class="flex items-start gap-3" data-cli-done={ok ? "ok" : "fail"}>
    <span
      class={[
        "flex size-10 shrink-0 items-center justify-center rounded-full",
        ok
          ? "bg-success/15 text-success"
          : "bg-destructive/15 text-destructive",
      ]}><Icon icon={ok ? "check" : "alert-circle"} class="size-5" /></span
    >
    <p class="m-0 text-muted-foreground" role={ok ? "status" : "alert"}>
      {ok ? t.okBody : t.failBody}
    </p>
  </div>
  <a
    class="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
    href="/">{t.open}</a
  >
</AuthFrame>
