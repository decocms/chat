/** Gives a Portuguese text of the app in the reader's language, with the values of its `{names}`. */
export type Translate = (
  text: string,
  vars?: Record<string, string | number>,
) => string;
