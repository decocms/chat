import type { ChatBridge } from "../../../app/chatTypes";
import type { Epic } from "../../../../shared/room";

type Words = {
  title: string;
  /** The agent's own words. */ note?: string;
  hint?: string;
};

/** What the deploy card says. */
export function productionWords(
  prod: NonNullable<Epic["prod"]>,
  changes: boolean,
  vb: Pick<ChatBridge, "t">,
): Words {
  if (changes)
    return {
      title: `🚀↻ ${vb.t("Uma versão está no ar · correções em andamento")}`,
      hint: vb.t(
        "Você pediu mudanças depois desse deploy; a próxima versão ainda não subiu.",
      ),
    };
  if (prod.stage === "verified")
    return {
      title: `✓✓ ${vb.t("Verificado em prod")}`,
      note: prod.note || undefined,
    };
  return {
    title: `🚀 ${vb.t("No ar")}`,
    hint: vb.t("Falta o agent verificar em prod."),
  };
}
