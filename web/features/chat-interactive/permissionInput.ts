// What a permission of your Claude will do, from the code line that claude-plugin/hooks/permission.sh puts under the
// tool's name: Bash's command, a file path, the short fields as "key: value · key: value", else the input as JSON (cut
// at 220 characters). A tool with no arguments sends `{}`. The composer, the user center and the tests read it here, so
// an empty input shows nothing and an object shows as fields, not as raw JSON.

export type PermissionField = { key: string; value: string };
export type PermissionInput =
  | { kind: "none" }
  | { kind: "code"; text: string }
  | { kind: "fields"; fields: PermissionField[] };

/** A field value longer than this shows cut, with the full text on expand and in its tooltip. */
export const FIELD_LIMIT = 120;

const NONE: PermissionInput = { kind: "none" };
const EMPTY = /^(\{\s*\}|\[\s*\]|null|undefined|""|'')?$/;
const PAIR = /^([\w.-]{1,60}): ([\s\S]*)$/;

const flat = (value: unknown): string =>
  typeof value === "string"
    ? value
    : Array.isArray(value) && value.every((item) => typeof item !== "object")
      ? value.map(String).join(", ")
      : typeof value === "object" && value !== null
        ? JSON.stringify(value)
        : String(value);

const blank = (value: unknown) =>
  value == null ||
  (typeof value === "string" && !value.trim()) ||
  (Array.isArray(value) && !value.length) ||
  (typeof value === "object" && !Object.keys(value).length);

function fromFields(fields: PermissionField[]): PermissionInput {
  const kept = fields.filter((field) => field.value.trim());
  if (!kept.length) return NONE;
  if (kept.length === 1) return { kind: "code", text: kept[0]!.value };
  return { kind: "fields", fields: kept };
}

function fromJson(value: unknown): PermissionInput {
  if (blank(value)) return NONE;
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return { kind: "code", text: flat(value) };
  return fromFields(
    Object.entries(value)
      .filter(([, item]) => !blank(item))
      .map(([key, item]) => ({ key, value: flat(item) })),
  );
}

/** The input of a permission, from its code line (without the backticks). `tool` is the tool's name: Bash is a command. */
export function permissionInput(raw: string, tool = ""): PermissionInput {
  const text = raw.trim();
  if (EMPTY.test(text)) return NONE;
  if (tool === "Bash") return { kind: "code", text };
  if (/^[{["]/.test(text)) {
    try {
      return fromJson(JSON.parse(text));
    } catch {
      // Cut JSON (the hook keeps 220 characters): show it as it is.
      return { kind: "code", text };
    }
  }
  const pairs = text.split(" · ").map((part) => part.match(PAIR));
  if (pairs.every(Boolean))
    return fromFields(
      pairs.map((pair) => ({ key: pair![1]!, value: pair![2]! })),
    );
  return { kind: "code", text };
}

/** A permission's body split in two: what Claude says it does (Markdown) and its input (the last line, in backticks). */
export function permissionParts(
  body: string,
  tool = "",
): { about: string; input: PermissionInput } {
  const match = body.match(/(?:^|\n)[ \t]*`([^`\n]*)`\s*$/);
  if (!match) return { about: body, input: NONE };
  return {
    about: body.slice(0, match.index).trim(),
    input: permissionInput(match[1]!, tool),
  };
}

/** The input on one line, for a short row (the user center): nothing when it is empty. */
export function permissionInputLine(input: PermissionInput): string {
  if (input.kind === "none") return "";
  if (input.kind === "code") return input.text;
  return input.fields.map(({ key, value }) => `${key}: ${value}`).join(" · ");
}

/** Your Claude's permission text with each code span read as an input: `{}` goes, an object becomes "key: value". */
export const readablePermissionText = (text: string) =>
  /^⏸/.test(text)
    ? text.replace(/`([^`\n]*)`/g, (_, raw: string) =>
        permissionInputLine(permissionInput(raw)),
      )
    : text;
