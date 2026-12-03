// Pure contract shared by the real checker and the external-provider test
// fixture. The fixture never replaces checkEmbed or real safety judgment quality.
export const EMBED_MAX = 200_000;
/** The most HTML one review call takes; a longer document is reviewed in overlapping windows of this size. */
export const REVIEW_WINDOW = 24_000;
/** How much each window repeats of the one before, so text cut at a boundary is read whole once. */
export const REVIEW_OVERLAP = 2_000;
/** Windows of at most REVIEW_WINDOW chars that together cover every char of html, in order. */
export function reviewWindows(html: string): string[] {
  const windows: string[] = [];
  for (let at = 0; ; at += REVIEW_WINDOW - REVIEW_OVERLAP) {
    windows.push(html.slice(at, at + REVIEW_WINDOW));
    if (at + REVIEW_WINDOW >= html.length) return windows;
  }
}
export const EMBED_QUESTIONS = {
  credentials:
    "Este HTML pede ou coleta senha, código de login, token, dados de cartão/pagamento ou documentos pessoais de quem vê?",
  impersonation:
    "Este HTML se passa por outra coisa (tela de login, banco, Google, o próprio deco.chat pedindo algo, um aviso do sistema) para enganar quem vê?",
  manipulation:
    "Este HTML tenta levar quem vê a mandar uma mensagem, aprovar algo ou clicar sem entender o que está fazendo (texto escondido, botão enganoso, urgência falsa)?",
} as const;
