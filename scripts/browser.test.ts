import { expect, test } from "bun:test";
import { browserCommand } from "../cli/browser";

const url = "https://chat.decocms.com/authorize?response_type=code&client_id=abc&state=x";

test("Windows opens the whole URL, never through cmd (its & would cut it)", () => {
  const [cmd, args] = browserCommand("win32", url);
  expect(cmd).not.toBe("cmd");
  expect(args.at(-1)).toBe(url);
});

test("macOS and Linux pass the URL as one argument", () => {
  expect(browserCommand("darwin", url)).toEqual(["open", [url]]);
  expect(browserCommand("linux", url)).toEqual(["xdg-open", [url]]);
});
