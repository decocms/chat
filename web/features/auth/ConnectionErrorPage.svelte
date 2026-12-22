<script lang="ts">
  import type { AuthPageMetadata } from "../../../shared/authPage";
  import AuthFrame from "./AuthFrame.svelte";
  import { buttonVariants } from "../../lib/studio/button";
  let {
    lang,
    failure,
    href,
  }: {
    lang: "en" | "pt";
    failure: NonNullable<AuthPageMetadata["connectionFailure"]>;
    href: string;
  } = $props();
  const copy = {
    en: {
      title: "Couldn't connect",
      failed: "Sign-in not finished. Try from Apps.",
      forbidden: "You're not in this room.",
      missing: "Connection not found.",
      rate: "Too many tries. Wait a moment.",
      "signed-out": "Your session ended. Sign in again.",
      back: "Back to deco.chat",
    },
    pt: {
      title: "Não deu para conectar",
      failed: "Login não concluído. Tente pela aba Apps.",
      forbidden: "Você não está nesta sala.",
      missing: "Conexão não encontrada.",
      rate: "Muitas tentativas. Aguarde um pouco.",
      "signed-out": "Sua sessão terminou. Entre de novo.",
      back: "Voltar ao deco.chat",
    },
  } as const;
  const room = $derived(
    new URL(href).pathname.match(
      /^\/api\/books\/([a-z0-9]{6,40})\/connections\//,
    )?.[1],
  );
  const back = $derived(room ? `/b/${room}` : "/");
</script>

<AuthFrame title={copy[lang].title}>
  <p role="alert" class="m-0 text-muted-foreground">
    {copy[lang][failure]}
  </p>
  <a class={buttonVariants()} href={back}>{copy[lang].back}</a>
</AuthFrame>
