import { errorText } from "../snackbar/errors";
import type { PinTarget } from "./model";
import type { PinIssue } from "./session";
import type { Translate } from "../../lib/translate";

/** Never the server's text (snackbar/errors.ts): a refusal's own line, else the action's. */
export const issueTitle = (t: Translate, issue: PinIssue) =>
  t(
    issue.kind === "rejected"
      ? errorText(issue.detail, "Não deu para atualizar os fixados.")
      : {
          "invalid-link": "Use um link http ou https válido.",
          offline: "Sem conexão. Reconectando…",
          "send-failed": "Não deu para fixar.",
          unconfirmed: "Ainda sem confirmação.",
          "already-pinned": "Este link já está nos fixados.",
        }[issue.kind],
  );

export const liveDetail = (t: Translate, host: string) =>
  t("Ao vivo · {host}", { host });

/** The second line of a row that opens inside deco.chat: a file or an app. */
export function insideDetail(
  t: Translate,
  target: Extract<PinTarget, { kind: "file" | "app" | "file-unloaded" }>,
  filesPending: boolean,
) {
  if (target.kind === "file-unloaded")
    return t(filesPending ? "Carregando arquivo…" : "Carregar arquivo");
  return target.kind === "app" ? t("App") : target.detail;
}

export const menuName = (t: Translate, name: string) =>
  t("Ações de {name}", { name });
