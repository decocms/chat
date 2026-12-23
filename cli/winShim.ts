/** Arguments that cmd.exe passes through as they are: no spaces, quotes or `& | < > ^ % !`. */
const PLAIN = /^[\w@./:=+-]+$/;

/**
 * How to start an agent (`claude`, `codex`, `opencode`) with fixed arguments, on every platform.
 *
 * On Windows, an agent installed with npm is a `.cmd` shim. Node refuses to start a `.cmd` or `.bat` without a shell
 * (EINVAL, since the CVE-2024-27980 fix), and without a shell a bare `claude` never finds `claude.cmd` either. So on
 * Windows, unless `bin` is an `.exe`, this runs it through cmd.exe as one quoted line (the args are not passed apart:
 * args with `shell` are deprecated in Node 24). Only for plain arguments (`PLAIN`), never for text from a person or a
 * room: with any other argument the call stays as it is. On macOS and Linux it always stays as it is.
 *
 * `const a = agentCmd(bin, args); spawnSync(a.file, a.args, { ...options, shell: a.shell })`.
 */
export function agentCmd(bin: string, args: string[]): { file: string; args: string[]; shell: boolean } {
  const cmd =
    process.platform === "win32" &&
    !/\.(exe|com)$/i.test(bin) &&
    !bin.includes('"') &&
    args.every((a) => PLAIN.test(a));
  return cmd ? { file: [`"${bin}"`, ...args].join(" "), args: [], shell: true } : { file: bin, args, shell: false };
}
