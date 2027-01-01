import type { Translate } from "../../../lib/translate";
import type { EmojiItem } from "../emojiCatalog";

/** The name over each group of the grid, by its key. */
export const groupNames = (t: Translate): Record<string, string> => ({
  recent: t("Recentes"),
  smileys: t("Rostos e emoções"),
  people: t("Pessoas"),
  nature: t("Animais e natureza"),
  food: t("Comida e bebida"),
  activities: t("Atividades"),
  travel: t("Viagens e lugares"),
  objects: t("Objetos"),
  symbols: t("Símbolos"),
  flags: t("Bandeiras"),
});
const english = () =>
  typeof document !== "undefined" &&
  document.documentElement.lang.startsWith("en");
/** What a screen reader says: the name in your language. The fixed set has only the shortcode. */
export const emojiLabel = (item: EmojiItem, named: boolean) =>
  named ? (english() ? item.en : item.pt) : `:${item.codes[0]}:`;
/** The tooltip: the name and its :shortcode:. */
export const emojiTitle = (item: EmojiItem, named: boolean) =>
  named && item.codes[0]
    ? `${emojiLabel(item, named)} :${item.codes[0]}:`
    : emojiLabel(item, named);
