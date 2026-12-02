// The CLI's arguments (cli/args.ts): `--help` / `-h` on any command prints the help and starts nothing
// (`deco-chat watch --verbose --help` started the runner).
import { expect, test } from "bun:test";
import { commandHelp, helpTopic, parseArgs } from "../cli/args";

const topic = (...argv: string[]) => helpTopic(parseArgs(argv));

test("--help or -h anywhere asks for that command's help", () => {
  expect(topic("watch", "--verbose", "--help")).toBe("watch");
  expect(topic("watch", "--verbose", "-h")).toBe("watch");
  expect(topic("watch", "-h", "--verbose")).toBe("watch");
  expect(topic("--help", "watch")).toBe("watch");
  expect(topic("call", "post", "--help")).toBe("call");
  expect(topic("--help")).toBe("");
  expect(topic("help")).toBe("");
  expect(topic("help", "listen")).toBe("listen");
});

test("no help asked: the command runs", () => {
  expect(topic("watch", "--verbose")).toBeUndefined();
  expect(topic()).toBeUndefined();
  expect(topic("call", "post", '{"text":"-h"}')).toBeUndefined();
});

test("a flag before -h does not take it as its value", () => {
  expect(parseArgs(["watch", "--verbose", "-h"]).flags).toEqual({ verbose: true, help: true });
  expect(parseArgs(["listen", "--room", "abc"]).flags).toEqual({ room: "abc" });
  expect(parseArgs(["call", "post", "-d", "@-"])).toEqual({ flags: { data: "@-" }, pos: ["call", "post"] });
  expect(parseArgs(["--origin=http://x"]).flags).toEqual({ origin: "http://x" });
});

test("a command's help: its usage lines and their continuation", () => {
  const help = ["title", "", "  deco-chat login                connect", "  deco-chat listen [--room]  wait", "  deco-chat listen --take   take", "                                 more about take", "  deco-chat watch   all", "", "Options: x"].join("\n");
  expect(commandHelp(help, "listen")).toBe("  deco-chat listen [--room]  wait\n  deco-chat listen --take   take\n                                 more about take");
  expect(commandHelp(help, "watch")).toBe("  deco-chat watch   all");
  expect(commandHelp(help, "nope")).toBe("");
});
