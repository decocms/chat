import type { Translate } from "../../../lib/translate";
import type { Hook, HookNotify } from "../api";

/** Why the server would refuse a picture, a webhook's or a bot's (`avatarProblem`). */
export const pictureProblemText = (
  problem: "type" | "empty" | "size",
  t: Translate,
) =>
  problem === "type"
    ? t("Use uma imagem PNG, JPEG ou WebP.")
    : problem === "empty"
      ? t("A imagem está vazia. Escolha outra.")
      : t("A imagem passa de 256 KB. Escolha uma menor.");

export const notifyItems = (
  t: Translate,
): { value: HookNotify; label: string; description: string }[] => [
  {
    value: "silent",
    label: t("Silencioso"),
    description: t("Só aparece na thread"),
  },
  {
    value: "unread",
    label: t("Não lida"),
    description: t("Marca a thread como não lida, sem push"),
  },
  {
    value: "push",
    label: t("Push"),
    description: t("Não lida e notificação no celular e no computador"),
  },
];

/** What the closed card says under the name. */
export function hookSummary(
  hook: Hook,
  t: Translate,
  ago: (ts: number) => string,
) {
  const used = hook.last_used_at
    ? t("usado {when}", { when: ago(hook.last_used_at) })
    : t("nunca usado");
  return hook.scope === "room"
    ? `${t("Abre uma thread por post")} · ${used}`
    : used;
}

export const curlExample = (hook: Hook, t: Translate) =>
  hook.scope === "room"
    ? `curl -X POST -H 'Content-Type: application/json' -d '{"title": "${t("Título da thread")}", "text": "${t("Olá do webhook")}", "key": "evento-1"}' ${hook.url}`
    : `curl -X POST -H 'Content-Type: application/json' -d '{"text": "${t("Olá do webhook")}"}' ${hook.url}`;
