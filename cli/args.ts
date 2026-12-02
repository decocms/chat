// The CLI's arguments: `--k v`, `--k=v`, `--k` (true), `-d <data>`, `-h` (help) and positionals. A `--help` or `-h`
// anywhere asks for help: the CLI prints it and exits 0 before it does anything (`deco-chat watch --verbose --help`
// started the runner, Gimenes, Dec 2026).

export type Args = { flags: Record<string, string | true>; pos: string[] };

export function parseArgs(argv: string[]): Args {
  const flags: Record<string, string | true> = {};
  const pos: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") flags.help = true; // never takes the next word as its value
    else if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=", 2);
      if (v !== undefined) flags[k] = v;
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith("--") && argv[i + 1] !== "-h") flags[k] = argv[++i];
      else flags[k] = true;
    } else if (a === "-d") flags.data = argv[++i] ?? "";
    else pos.push(a);
  }
  return { flags, pos };
}

/** The command to show help for: undefined = no help asked; "" = the whole help. `deco-chat help <cmd>` and
 *  `deco-chat <cmd> --help` show that command's help. */
export function helpTopic({ flags, pos }: Args): string | undefined {
  if (pos[0] === "help") return pos[1] ?? "";
  if (flags.help === undefined) return undefined;
  return pos[0] ?? "";
}

/** The part of the help text about one command: its usage lines (`  deco-chat <cmd> …`) and their indented
 *  continuation lines. Empty when the help has no such command. */
export function commandHelp(help: string, cmd: string): string {
  const lines = help.split("\n");
  const out: string[] = [];
  let inside = false;
  for (const l of lines) {
    const usage = l.match(/^ {2}deco-chat (\S+)/);
    if (usage) inside = usage[1] === cmd;
    else if (!/^ {3,}\S/.test(l)) inside = false;
    if (inside) out.push(l);
  }
  return out.join("\n");
}
