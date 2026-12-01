/** The openers of the plugin's hook questions (claude-plugin/hooks/permission.sh, question.sh): a Claude that stops
 *  and waits on its human. Shared by the Worker (src/privateAsk.ts), the composer and the notification policy. */
export const ASK_OPENER =
  /^(⏸ Seu Claude (pede permissão|quer seguir)|❓ Seu Claude pergunta)/;
