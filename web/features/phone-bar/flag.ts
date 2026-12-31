import { accountHint } from "../../../shared/accountHint";

/** Who has the phone's bottom bar is the server's answer (src/flags.ts `phoneBarOn`, /api/me `flags.phone_bar`). The
 *  browser keeps the last one, so a reload draws the right bars before /api/me answers. It keeps whose answer it was
 *  (the account's hint, shared/accountHint.ts): the next person of this browser starts without the bar. Nothing kept is
 *  off. */
const KEY = "deco-phone-bar-server";
type Store = Pick<Storage, "getItem" | "setItem">;

/** `hint`: the page's account, from its cookie, which is there before /api/me answers. */
export function rememberedPhoneBar(
  storage: Pick<Store, "getItem"> | null | undefined,
  hint: string | null,
) {
  try {
    return !!hint && storage?.getItem(KEY) === hint;
  } catch {
    return false;
  }
}
/** Sign-out, another account, or a person without the bar. */
export function forgetPhoneBar(
  storage: Pick<Store, "setItem"> | null | undefined,
) {
  try {
    storage?.setItem(KEY, "");
  } catch {
    /* Disabled storage keeps nothing. */
  }
}
/** Keeps that `email` has the bar. `current` is asked again after the hash: a sign-out can come first. */
export async function rememberPhoneBar(
  storage: Pick<Store, "setItem"> | null | undefined,
  email: string,
  current: () => boolean = () => true,
) {
  try {
    const hint = await accountHint(email);
    if (current()) storage?.setItem(KEY, hint);
  } catch {
    /* No storage or no Web Crypto: the next reload draws the old bars until /api/me answers. */
  }
}
