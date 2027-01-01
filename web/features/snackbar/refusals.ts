/**
 * The room's known refusals, each in the person's words (the warnings standard, chat-ux `guia-texto-de-erro.md`
 * "Recusas do servidor"): one short sentence, sentence case and a period, translated (application/copy.ts has the
 * English). The server's own text is never shown: it is matched here, and only its code goes to the console. A reason not in this
 * list is "Não deu certo.". Desktop has the same list (chat-desktop `src/snackbar.rs` REFUSALS).
 *
 * Each entry is the server's text (src/book.ts `Refused`, `changeMessage`, `react`, `pinAdd`; shared/dm.ts,
 * shared/roomArchive.ts; the content RPC's FORBIDDEN) as a prefix, lower case: the server may add detail after it.
 */
export const REFUSALS: readonly (readonly [server: string, copy: string])[] = [
  ["this room is archived", "Esta sala está arquivada."],
  ["this conversation is receive-only", "Esta conversa só recebe mensagens."],
  ["not a member of this room", "Você não tem acesso a esta sala."],
  ["forbidden", "Você não tem acesso a esta sala."],
  ["unknown thread", "Esta thread não existe mais."],
  ["unknown epic", "Esta thread não existe mais."],
  ["thread_killed", "Esta thread não existe mais."],
  ["empty message: to remove it", "Para tirar o texto, apague a mensagem."],
  ["empty message", "A mensagem está vazia."],
  ["blocked:", "Segredos não entram na sala."],
  ["you can delete only", "Só apague suas mensagens ou dos seus agents."],
  ["only its author can edit", "Você só pode editar suas próprias mensagens."],
  ["no such message", "Essa mensagem não existe mais."],
  ["this message was deleted", "Essa mensagem não existe mais."],
  ["unknown message", "Essa mensagem não existe mais."],
  [
    "a thread started from this message",
    "Apague antes a thread desta mensagem.",
  ],
  ["this message already has a thread", "Esta mensagem já tem uma thread."],
  ["other people wrote in this thread", "Só dá para apagar threads só suas."],
  [
    "only the person who started this thread (or whose message or agent did) can kill",
    "Só quem abriu a thread pode matá-la.",
  ],
  [
    "only the person who started this thread (or whose message or agent did) can bring",
    "Só quem abriu a thread pode trazê-la de volta.",
  ],
  ["a dm keeps its name", "Uma DM não muda de nome."],
  ["a dm has no epics", "Uma DM não tem threads."],
  ["too many different reactions", "Esta mensagem já tem reações demais."],
  ["20 pins max", "Já são 20 fixados, o máximo."],
  ["not a valid url", "Use um link http ou https válido."],
  ["only http(s) links", "Use um link http ou https válido."],
  ["not your open question", "Essa pergunta já foi fechada."],
  [
    "only the room owner sees a message's history",
    "Só o dono da sala vê o histórico.",
  ],
  ["that time is already past", "Esse horário já passou."],
  ["that time is too far ahead", "Escolha um dia em até um ano."],
  ["too many scheduled messages", "Já são 50 mensagens programadas, o máximo."],
  ["scheduled message too long", "Texto longo demais para programar."],
  ["this scheduled message was already sent", "Essa mensagem já foi enviada."],
  ["no such scheduled message", "Essa mensagem não está mais programada."],
  ["the scheduled message could not be sent now", "Não deu para enviar."],
  ["suggestion changed", "A sugestão mudou."],
];
/** The known refusal's sentence (a `t()` key), or undefined: never the server's text. */
export function refusalText(reason: unknown): string | undefined {
  const raw =
    typeof reason === "string"
      ? reason
      : reason && typeof reason === "object"
        ? ((reason as { error?: unknown; message?: unknown }).error ??
          (reason as { message?: unknown }).message)
        : undefined;
  if (typeof raw !== "string") return undefined;
  const low = raw.trim().toLowerCase();
  return REFUSALS.find(([server]) => low.startsWith(server))?.[1];
}
