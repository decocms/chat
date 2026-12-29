// The feedback dialog's words (FeedbackDialog.svelte), Portuguese first as the app's other copy.
const pt = {
  title: "Mandar feedback",
  description: "Vai direto pra equipe do deco.chat.",
  kind: "Tipo",
  problem: "Problema",
  idea: "Ideia",
  praise: "Elogio",
  placeholderProblem: "O que aconteceu? O que você esperava?",
  placeholderIdea: "O que você queria que o deco.chat fizesse?",
  placeholderPraise: "O que você curtiu?",
  note: "Junto vai de onde você mandou (web ou app), pra gente conseguir reproduzir.",
  cancel: "Cancelar",
  send: "Enviar",
  sending: "Enviando…",
  failed: "Não deu pra enviar. Tente de novo.",
  limited: "Muitos envios agora. Tente daqui a pouco.",
  receivedTitle: "Recebido!",
  received:
    "Obrigada! A equipe lê todos. Uma cópia foi pro seu chat, e é lá que a gente te avisa quando tiver novidade.",
  seeInChat: "Ver no chat",
  close: "Fechar",
  dexAlt: "O Dex pegando um aviãozinho de papel",
} as const;
const en: Record<keyof typeof pt, string> = {
  title: "Send feedback",
  description: "It goes straight to the deco.chat team.",
  kind: "Kind",
  problem: "Problem",
  idea: "Idea",
  praise: "Praise",
  placeholderProblem: "What happened? What did you expect?",
  placeholderIdea: "What would you like deco.chat to do?",
  placeholderPraise: "What did you like?",
  note: "Where you sent it from (web or app) goes along, so we can reproduce it.",
  cancel: "Cancel",
  send: "Send",
  sending: "Sending…",
  failed: "Could not send it. Try again.",
  limited: "Too many sends right now. Try again in a bit.",
  receivedTitle: "Got it!",
  received:
    "Thank you! The team reads every one. A copy went to your chat, and that is where we will tell you when there is news.",
  seeInChat: "See in chat",
  close: "Close",
  dexAlt: "Dex catching a paper plane",
};
export type FeedbackCopy = Record<keyof typeof pt, string>;
export const feedbackCopy = (lang: "pt" | "en"): FeedbackCopy =>
  lang === "en" ? en : pt;
