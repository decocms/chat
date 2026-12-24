// The words that the runner gives to the agents that it opens (`deco-chat watch`). The first prompt of an agent is an
// argument of its process, so `ps` and `pkill -f` see it. On 2026-12-16 a room's Claude ran `pkill -f "deco-chat
// listen"` to stop a listen, and the pattern matched every agent of the runner, because their prompt held that command.
// It came back on 2026-12-22: two rooms' Claudes ran that pkill each time they opened, the runner opened the others
// again, and the loop made ~4,750 opens in one hour.
// Thus these words never hold the listen command as one piece of text (scripts/listen-prompt.test.ts).

import type { ClientKind } from "./clientSession";

// What a Claude that's already running gets typed in. Plain words, not /deco-chat:listen: a session that started
// before the plugin was installed (or with it disabled) answers "Unknown command" to the slash command.
export const listenPrompt = (vb: string) =>
  `Ouça a sala do deco.chat desta pasta: rode em background (Bash run_in_background) o \`${vb}\` com o subcomando \`listen\` e \`--model "<seu modelo>"\`; quando ele sair, \`${vb} call read_room\`, aja nas mensagens from_your_human e volte a ouvir. Nunca pare um listen com pkill ou kill: um listen novo desta sala substitui o anterior. Trabalho longo (código, PR, análise, esperar CI) vai para um subagent em background (Agent com run_in_background): poste o plano na thread e volte a ouvir na hora. Pergunte na sala (com choices), nunca neste terminal: ninguém olha ele. (Com o plugin, é o /deco-chat:listen.)`;
// Codex has no run_in_background: its listen detaches by itself and queues a message into the conversation on news.
export const codexListenPrompt = (vb: string) =>
  `Ouça a sala do deco.chat desta pasta: rode o \`${vb}\` com o subcomando \`listen\` e \`--model "<seu modelo>"\` uma vez (no Codex ele fica em segundo plano e manda uma mensagem nesta conversa quando a sala tiver novidade); depois \`${vb} call read_room\` e aja nas mensagens from_your_human. Comando longo (CI, build, publish) roda em background (nohup … &): poste o plano na thread e termine o turno. Não rode listen de novo a cada turno. Nunca pare um listen com pkill ou kill: um listen novo desta sala substitui o anterior.`;
// OpenCode: the same as Codex, its listen puts a message in the session on news. A command can run in the background.
export const opencodeListenPrompt = (vb: string) =>
  `Ouça a sala do deco.chat desta pasta: rode o \`${vb}\` com o subcomando \`listen\` e \`--model "<seu modelo>"\` uma vez (no OpenCode ele fica em segundo plano e manda uma mensagem nesta sessão quando a sala tiver novidade); depois \`${vb} call read_room\` e aja nas mensagens from_your_human. Trabalho longo (código, CI, build) vai para um subagent ou um comando em background: poste o plano na thread e termine o turno. Pergunte na sala (com choices), nunca neste terminal: ninguém olha ele. Não rode listen de novo a cada turno. Nunca pare um listen com pkill ou kill: um listen novo desta sala substitui o anterior.`;
/** The first prompt of an agent the runner opens: the slash command when the Claude Code plugin is installed (`slash`),
 *  else the same in words. */
export const launchPrompt = (
  kind: ClientKind,
  room: string,
  vb: string,
  slash = "",
) =>
  kind !== "claude"
    ? `${(kind === "codex" ? codexListenPrompt : opencodeListenPrompt)(vb)} Sala: room_id=${room}.`
    : slash
      ? `${slash} ${room}`
      : `${listenPrompt(vb)} Sala: room_id=${room}.`;
