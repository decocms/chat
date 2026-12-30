import { spawn } from "node:child_process";

// How to open `url` in the default browser. Windows: never through cmd (`cmd /c start "" url`), whose `&` ends the
// command, so the browser got `/authorize?response_type=code` alone ("client_id is required", Hugo 2026-12-15: the
// app's "Entrar" never logged anyone in on Windows). rundll32's FileProtocolHandler takes the URL as one argument.
export function browserCommand(platform: string, url: string): [string, string[]] {
  if (platform === "darwin") return ["open", [url]];
  if (platform === "win32") return ["rundll32", ["url.dll,FileProtocolHandler", url]];
  return ["xdg-open", [url]];
}

export function openBrowser(url: string) {
  if (process.env.DECO_CHAT_NO_BROWSER) return;
  const [cmd, args] = browserCommand(process.platform, url);
  // a missing opener (no xdg-open) is an 'error' event, not a throw: the URL printed above is the way in then
  // windowsHide: false, unlike every other spawn here: rundll32 hands its SW_HIDE on to the browser it starts, which then
  // opens hidden (login looked dead). rundll32 has no console, so there is no window to hide.
  try {
    spawn(cmd, args, { windowsHide: false, stdio: "ignore", detached: true }).on("error", () => {}).unref();
  } catch {}
}
