// The title "Abrir thread" gives a thread made from a message (Gimenes #4123). Shared so the server can tell that a
// thread still has this cut text and name it with the model (Book.nameWorkThread). Browser-safe: no imports.

/** The first line of the message's stored text, no Markdown, at most 60 characters, cut at a word. */
export function messageThreadTitle(text: string) {
  const line = (text.split("\n").find((part) => part.trim()) ?? "")
    .replace(/\*\*|`|^[#>]+ ?|\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (line.length <= 60) return line;
  const cut = line.slice(0, 60);
  const space = cut.lastIndexOf(" ");
  return `${(space > 30 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
