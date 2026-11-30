/** The code that a code block's copy button copies: its text without the line break that ends the block. */
export function codeText(text: string): string {
  return text.replace(/\r?\n$/, "");
}
