// Your company's custom emoji (src/customEmoji.ts): the reaction picker's "Da empresa" and Settings › Emoji read and
// change the same list. It is read again at each picker open: a colleague may have added one since.
import { writable } from "svelte/store";
import { client } from "../../lib/client/api";
import {
  CustomEmojiList,
  CustomEmojiResult,
  ErrorBody,
} from "../../../shared/schemas";

/** null until the first read. */
export const companyEmoji = writable<CustomEmojiList | null>(null);

let reading: Promise<void> | null = null;
export function refreshCompanyEmoji(): Promise<void> {
  return (reading ??= client("/")
    .api.org.emoji.$get({}, { init: { cache: "no-store" } })
    .then(async (response) => {
      const list = CustomEmojiList.safeParse(await response.json());
      if (response.ok && list.success) companyEmoji.set(list.data);
    })
    // The list stays as it was; the next open reads again.
    .catch(() => {})
    .finally(() => {
      reading = null;
    }));
}

const failure = async (response: Response) => {
  const body = ErrorBody.safeParse(await response.json().catch(() => null));
  return body.success ? body.data.error : `HTTP ${response.status}`;
};

/** Adds one (the picture already 128 px: account/image.ts emojiImage): null, or why it was refused. */
export async function addCompanyEmoji(
  name: string,
  picture: Blob,
): Promise<string | null> {
  const response = await client("/").api.org.emoji[":name"].$put(
    { param: { name } },
    { init: { body: picture, headers: { "content-type": picture.type } } },
  );
  if (!response.ok) return failure(response);
  const added = CustomEmojiResult.safeParse(await response.json());
  if (added.success)
    companyEmoji.update(
      (list) =>
        list && {
          ...list,
          emoji: [...list.emoji, added.data.emoji].sort((a, b) =>
            a.name.localeCompare(b.name),
          ),
        },
    );
  return null;
}

/** Removes one: null, or why it failed. */
export async function removeCompanyEmoji(name: string): Promise<string | null> {
  const response = await client("/").api.org.emoji[":name"].$delete({
    param: { name },
  });
  if (!response.ok) return failure(response);
  companyEmoji.update(
    (list) =>
      list && { ...list, emoji: list.emoji.filter((e) => e.name !== name) },
  );
  return null;
}
