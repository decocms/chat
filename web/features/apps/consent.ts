import { createCell } from "../../lib/cell.svelte";
import type { Connection } from "../../../shared/schemas";
import type { AppTarget } from "./model";
/** cut: the detail is only the start of a longer text. */
export type AppQuestion = Readonly<{
  what: string;
  detail: string;
  cut: boolean;
}>;
type Translate = (
  text: string,
  vars?: Record<string, string | number>,
) => string;
/** Whoever linked the server chose its title, so the question names its host too. */
export const usingTool = (
  t: Translate,
  tool: string,
  connection: Pick<Connection, "title" | "host">,
) =>
  t("usar {tool} em {conn}", {
    tool,
    conn: `${connection.title} (${connection.host})`,
  });
/** What the person is asked before the first request to an app's server, or null: open it at once. An app in a document
 *  and an agent's app_open always ask. Any other opening that is not their own click (`chosen`) asks when its calls
 *  carry their deco Studio session: the link's author chose the tool and its arguments. */
export function questionBeforeOpening(
  t: Translate,
  target: AppTarget,
  connection: Connection | undefined,
  how: { always: boolean; chosen: boolean },
) {
  if (!connection) return null;
  if (!how.always && (how.chosen || !connection.studio_session)) return null;
  const args = JSON.stringify(target.args ?? {});
  return {
    what: usingTool(t, target.tool, connection),
    detail:
      t("Abrir este app pode executar ferramentas na sua conta.") +
      (args === "{}" ? "" : `\n${args}`),
  };
}
/** A rendered button owns one exact question; an old A button can never decide unseen B. */
export function createAppConsent(current: () => boolean) {
  const question = createCell<AppQuestion | null>(null),
    queue: { question: AppQuestion; resolve(value: boolean): void }[] = [];
  let active = true;
  function cancel() {
    for (const item of queue.splice(0)) item.resolve(false);
    question.set(null);
  }
  return {
    question,
    ask(what: string, detail: string): Promise<boolean> {
      if (!active || !current() || queue.length >= 16)
        return Promise.resolve(false);
      return new Promise((resolve) => {
        const item = {
          question: Object.freeze({
            what,
            detail: detail.slice(0, 600),
            cut: detail.length > 600,
          }),
          resolve,
        };
        queue.push(item);
        if (queue.length === 1) question.set(item.question);
      });
    },
    choose(intent: AppQuestion, answer: boolean) {
      if (!active || !current() || queue[0]?.question !== intent) return false;
      queue.shift()?.resolve(answer);
      question.set(queue[0]?.question || null);
      return true;
    },
    cancel,
    dispose() {
      active = false;
      cancel();
    },
  };
}
