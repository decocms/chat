<script lang="ts" module>
  const WORDS = {
    thread: {
      pt: {
        title: "Esta thread ainda não tem doc",
        description: "O plano, as decisões e o que foi entregue nesta thread.",
        ask: "Escreve o doc desta thread: o plano, o que já foi decidido e o que falta.",
      },
      en: {
        title: "This thread has no doc yet",
        description:
          "The plan, the decisions and what was delivered in this thread.",
        ask: "Write this thread's doc: the plan, what's decided and what's left.",
      },
    },
    room: {
      pt: {
        title: "Escreva pra que serve esta sala",
        description:
          "O objetivo, o que entra e o que fica de fora, e como saber que deu certo. Todo Claude da sala lê isto primeiro.",
        ask: "Lê o projeto e escreve o doc da sala: objetivo, escopo, critério de sucesso e próximos passos.",
      },
      en: {
        title: "Write what this room is for",
        description:
          "The goal, what's in and what's out, and how you'll know it worked. Every Claude in the room reads this first.",
        ask: "Read the project and write the room doc: goal, scope, success criterion and next steps.",
      },
    },
  };
  const BUTTONS = {
    pt: { write: "Começar a escrever", ask: "Peça pro seu Claude" },
    en: { write: "Start writing", ask: "Ask your Claude" },
  };
</script>

<script lang="ts">
  import type { ComponentProps } from "svelte";
  import PaneEmpty from "../../../lib/components/PaneEmpty.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { paneIcons } from "../paneIcons";
  /** A doc with no text: what it is for, and who can start it (you, or your Claude). */
  let {
    of,
    lang,
    member,
    onedit,
    onask,
  }: {
    of: "thread" | "room";
    lang: string;
    /** A member of the room may write. */
    member: boolean;
    onedit: () => void;
    onask: ComponentProps<typeof PaneEmpty>["onask"];
  } = $props();
  const language = () => (lang === "en" ? "en" : "pt");
  const words = () => WORDS[of][language()];
  const buttons = () => BUTTONS[language()];
</script>

{#snippet write()}{#if member}<Button onclick={onedit}
      ><Icon icon="pencil-01" size={16} />{buttons().write}</Button
    >{/if}{/snippet}
<PaneEmpty
  icon={paneIcons.doc}
  title={words().title}
  description={words().description}
  action={write}
  ask={words().ask}
  askLabel={buttons().ask}
  {onask}
/>
