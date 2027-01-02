// The feedback dialog's words (FeedbackDialog.svelte), Portuguese first as the app's other copy. They thank the person
// and promise no answer: nothing in the app sends one (Pamela, thread b4b2017f).
const pt = {
  title: "Mandar feedback",
  description: "Vai pra equipe do deco.chat.",
  kind: "Tipo",
  problem: "Problema",
  idea: "Ideia",
  praise: "Elogio",
  placeholderProblem: "O que aconteceu? O que você esperava?",
  placeholderIdea: "O que você queria que o deco.chat fizesse?",
  placeholderPraise: "O que você curtiu?",
  attach: "Anexar print ou vídeo",
  attachHint: "Ou cole e arraste aqui. Até 5, 10 MB cada.",
  attachMore: "Anexar mais",
  remove: "Tirar",
  includeSystem: "Incluir versão e sistema",
  tooMany: "No máximo 5 anexos.",
  onlyMedia: "Só prints e vídeos.",
  tooBig: "Arquivo grande demais (até 10 MB).",
  uploadFailed: "Não deu pra anexar. Tire e tente de novo.",
  cancel: "Cancelar",
  send: "Enviar",
  sending: "Enviando…",
  failed: "Não deu pra enviar. Tente de novo.",
  limited: "Muitos envios agora. Tente daqui a pouco.",
  receivedTitle: "Recebemos seu feedback",
  received: "Valeu! Já está com a equipe do deco.chat.",
  seeInChat: "Ver no chat",
  close: "Fechar",
  dexAlt: "O Dex pegando um aviãozinho de papel",
} as const;
const en: Record<keyof typeof pt, string> = {
  title: "Send feedback",
  description: "It goes to the deco.chat team.",
  kind: "Kind",
  problem: "Problem",
  idea: "Idea",
  praise: "Praise",
  placeholderProblem: "What happened? What did you expect?",
  placeholderIdea: "What would you like deco.chat to do?",
  placeholderPraise: "What did you like?",
  attach: "Attach a screenshot or video",
  attachHint: "Or paste or drop it here. Up to 5, 10 MB each.",
  attachMore: "Attach more",
  remove: "Remove",
  includeSystem: "Include version and system",
  tooMany: "At most 5 attachments.",
  onlyMedia: "Only screenshots and videos.",
  tooBig: "File too big (up to 10 MB).",
  uploadFailed: "Could not attach it. Remove it and try again.",
  cancel: "Cancel",
  send: "Send",
  sending: "Sending…",
  failed: "Could not send it. Try again.",
  limited: "Too many sends right now. Try again in a bit.",
  receivedTitle: "We got your feedback",
  received: "Thank you! It's with the deco.chat team.",
  seeInChat: "See in chat",
  close: "Close",
  dexAlt: "Dex catching a paper plane",
};
export type FeedbackCopy = Record<keyof typeof pt, string>;
export const feedbackCopy = (lang: "pt" | "en"): FeedbackCopy =>
  lang === "en" ? en : pt;

/** "Novidades" (NewsDialog.svelte). */
const news = {
  pt: {
    title: "Novidades",
    empty: "Sem novidades por enquanto.",
    version: "Versão",
    close: "Fechar",
  },
  en: {
    title: "What's new",
    empty: "No notes for now.",
    version: "Version",
    close: "Close",
  },
};
export const newsCopy = (lang: "pt" | "en") => news[lang];
