/** The new tags in a typed or pasted text: split, trimmed, and without the ones already there. */
export function newTags(text: string, delimiters: string[], tags: string[]) {
  const pattern = new RegExp(
    `[${delimiters.map((d) => d.replace(/[\\^\]-]/g, "\\$&")).join("")}]`,
  );
  const next = text
    .split(pattern)
    .map((part) => part.trim())
    .filter((part) => part && !tags.includes(part));
  return [...new Set(next)];
}
