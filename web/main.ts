import "./styles";
import { syncThemeColor } from "./features/pwa/themeColor";

syncThemeColor(document);

if (document.querySelector('meta[name="vb-page"]')) {
  const target = document.getElementById("app");
  if (!target) throw new Error("Missing page root");
  const { mountAuthPage } = await import("./features/auth/mount");
  mountAuthPage(target, document);
} else {
  const target = document.getElementById("app");
  if (!target) throw new Error("Missing application root");
  // a room page this browser asked to open in the desktop app (Settings → This device); this page stays behind it
  const { browserPrefs, openInDesktop } =
    await import("./features/download/desktopLink");
  openInDesktop(window, browserPrefs());
  const { mountApplication } = await import("./features/application/mount");
  mountApplication(target, document);
}
