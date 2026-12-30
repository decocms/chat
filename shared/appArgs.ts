/** Default arguments of an MCP app: a URL query after the tool in a doc marker, a pin or app_open
 * (`[[app:<connection>/<tool>?org=acme&site=shop]]`). They become the input of the app's opening tool call. */
export type AppArgs = Record<string, string>;

const key = /^[A-Za-z_][\w.-]{0,63}$/;
export const APP_ARGS_MAX = 1000;
const MAX_KEYS = 20;
const MAX_VALUE = 500;

/** Parses `a=1&b=x%20y` (with or without a leading `?`). null = not legal args; {} = none. */
export function parseAppArgs(query: string): AppArgs | null {
  const text = query.startsWith("?") ? query.slice(1) : query;
  if (!text) return {};
  if (text.length > APP_ARGS_MAX || /[\s\u0000-\u001f\u007f|\]#]/.test(text))
    return null;
  const args: AppArgs = {};
  const parts = text.split("&");
  if (parts.length > MAX_KEYS) return null;
  for (const part of parts) {
    const at = part.indexOf("=");
    if (at <= 0) return null;
    let name: string, value: string;
    try {
      name = decodeURIComponent(part.slice(0, at));
      value = decodeURIComponent(part.slice(at + 1).replace(/\+/g, " "));
    } catch {
      return null;
    }
    if (
      !key.test(name) ||
      name === "__proto__" ||
      value.length > MAX_VALUE ||
      /[\u0000-\u001f\u007f]/.test(value) ||
      Object.hasOwn(args, name)
    )
      return null;
    args[name] = value;
  }
  return args;
}

/** The canonical query (without `?`), "" when there are none. */
export function formatAppArgs(args: AppArgs | undefined): string {
  if (!args) return "";
  return Object.entries(args)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
}

/** Splits `<target>?<query>`; args null = illegal query. */
export function splitAppRef(ref: string): {
  target: string;
  args: AppArgs | null;
} {
  const at = ref.indexOf("?");
  if (at < 0) return { target: ref, args: {} };
  return { target: ref.slice(0, at), args: parseAppArgs(ref.slice(at + 1)) };
}

/** Keeps only the keys the tool's inputSchema declares (all, when it declares no properties). */
export function appInput(
  args: AppArgs | undefined,
  inputSchema: unknown,
): Record<string, unknown> {
  if (!args) return {};
  const properties =
    inputSchema &&
    typeof inputSchema === "object" &&
    "properties" in inputSchema &&
    inputSchema.properties &&
    typeof inputSchema.properties === "object"
      ? (inputSchema.properties as Record<string, unknown>)
      : null;
  const input: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(args)) {
    if (properties && !Object.hasOwn(properties, name)) continue;
    const type = (properties?.[name] as { type?: unknown } | undefined)?.type;
    input[name] =
      type === "number" || type === "integer"
        ? Number.isFinite(Number(value)) && value.trim() !== ""
          ? Number(value)
          : value
        : type === "boolean" && (value === "true" || value === "false")
          ? value === "true"
          : value;
  }
  return input;
}
