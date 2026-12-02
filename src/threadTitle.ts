// The title of the thread an ack opens (Book.workThread). The thread first gets the cut start of the request; then
// one cheap model call (MODEL_CLASSIFY, reasoning off, the call that names a new room) gives it a name in the
// convention "<Objeto>: <o que muda / o problema>", 3 to 7 words. A failed call keeps the cut text.

/** The cut start of a request: the thread's title until the model names it, and the title if the call fails. */
export function cutTitle(text: string, max = 70) {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  // No lone half of a surrogate pair (an emoji) at the cut.
  const head = line.slice(0, max).replace(/[\uD800-\uDBFF]$/, "");
  return `${head.replace(/\s+\S*$/, "")}…`;
}

export function threadTitlePrompt(text: string, quote?: string) {
  return `Someone asked their agent for something in a chat room, and the agent opened a thread for it. Name the thread.
Rules:
- Form: "<Object>: <what changes or the problem>". 3 to 7 words.
- The language of the request.
- No request verbs ("cria", "olha", "faz", "make", "look", "please"). No quotes, no final period.
- Only what the request says. A reply_quote is the message it answers: use it to know what the request is about.
Good: "Threads: nome automático a partir do pedido". Good: "Push: notificações não chegam (desktop e celular)".
Bad: "acabei de abrir essa thread aqui, mas olha como o nome…".
${quote ? `\n<reply_quote>\n${quote.slice(0, 600)}\n</reply_quote>\n` : ""}
<request>
${text.slice(0, 1500)}
</request>`;
}

/** The model's title, cleaned; null when it is not a usable name (empty, too long, too many words). */
export function cleanThreadTitle(raw: string): string | null {
  const quotes = /^["'“”‘’«»`]+|["'“”‘’«»`]+$/g;
  // Quotes, then a final period, then quotes again: '"Title".' and '"Title."' both come out clean.
  const t = raw.replace(/\s+/g, " ").trim().replace(quotes, "").replace(/[\s.]+$/, "").replace(quotes, "").trim();
  if (!t || t.length > 80) return null;
  const words = t.split(" ").length;
  return words >= 3 && words <= 7 ? t : null;
}
