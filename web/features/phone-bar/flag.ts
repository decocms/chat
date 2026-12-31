/** Who has the phone's bottom bar is the server's answer (src/flags.ts `phoneBarOn`, /api/me `flags.phone_bar`). The
 *  browser keeps the last one, so a reload draws the right bars before /api/me answers. Nothing kept is off. */
const KEY = "deco-phone-bar-server";
export function rememberPhoneBar(
  storage: Pick<Storage, "setItem"> | null | undefined,
  on: boolean,
) {
  try {
    storage?.setItem(KEY, on ? "1" : "0");
  } catch {
    /* Disabled storage: the next reload draws the old bars until /api/me answers. */
  }
}
export function rememberedPhoneBar(
  storage: Pick<Storage, "getItem"> | null | undefined,
) {
  try {
    return storage?.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
