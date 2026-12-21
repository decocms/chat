// The download page's choice of file (/download): which system and chip the browser runs on. Pure, so the tests can
// feed it user agents. The files are the release's (docs/app.md, "Release"), named after `deco.chat-`.
export type DownloadOs = "mac" | "windows" | "linux" | "phone" | "other";
export type DownloadPlatform = { os: DownloadOs; arch: "arm" | "x86" | null };
/** navigator.userAgentData (Chromium only; architecture from getHighEntropyValues) and navigator.maxTouchPoints. */
export type PlatformHints = {
  platform?: string;
  architecture?: string;
  mobile?: boolean;
  touchPoints?: number;
};
export const DOWNLOADS = [
  "macos-aarch64.dmg",
  "macos-x86_64.dmg",
  "windows-x86_64.msi",
  "linux-x86_64.AppImage",
  "linux-x86_64.deb",
] as const;
export type Download = (typeof DOWNLOADS)[number];

export function detectPlatform(
  ua: string,
  hints: PlatformHints = {},
): DownloadPlatform {
  const phone = { os: "phone", arch: null } as const;
  if (hints.mobile || /Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return phone;
  const p = hints.platform ?? "";
  const arch =
    hints.architecture === "arm"
      ? "arm"
      : hints.architecture === "x86"
        ? "x86"
        : null;
  if (/mac/i.test(p) || /Macintosh|Mac OS X/.test(ua))
    // iPadOS Safari says "Macintosh"; only the touch screen tells it apart. Safari and Firefox on Apple Silicon say
    // "Intel Mac OS X" too, so the user agent never gives the chip.
    return (hints.touchPoints ?? 0) > 1 ? phone : { os: "mac", arch };
  if (/^win/i.test(p) || /Windows/.test(ua)) return { os: "windows", arch };
  if (/CrOS/.test(ua)) return { os: "other", arch: null };
  if (/linux/i.test(p) || /Linux|X11/.test(ua))
    return {
      os: "linux",
      arch: arch ?? (/aarch64|arm/i.test(ua) ? "arm" : "x86"),
    };
  return { os: "other", arch: null };
}

/** The main buttons (two on a Mac whose chip is not known), the secondary file, and the rest for "other systems". */
export function downloadsFor({ os, arch }: DownloadPlatform): {
  main: Download[];
  secondary: Download[];
  rest: Download[];
} {
  const main: Download[] =
    os === "mac"
      ? arch === "arm"
        ? ["macos-aarch64.dmg"]
        : arch === "x86"
          ? ["macos-x86_64.dmg"]
          : ["macos-aarch64.dmg", "macos-x86_64.dmg"]
      : os === "windows"
        ? ["windows-x86_64.msi"]
        : os === "linux" && arch !== "arm"
          ? ["linux-x86_64.AppImage"]
          : [];
  const secondary: Download[] =
    main[0] === "linux-x86_64.AppImage" ? ["linux-x86_64.deb"] : [];
  return {
    main,
    secondary,
    rest: DOWNLOADS.filter((d) => !main.includes(d) && !secondary.includes(d)),
  };
}

/** The deco.chat Android app's Play listing (decocms/chat-android, applicationId `cx.deco.android`). */
export const PLAY_STORE =
  "https://play.google.com/store/apps/details?id=cx.deco.android";

/**
 * Which app the web offers on this device (Pamela, deco.chat thread bb0e1b19, 2026-12-21): a computer (macOS,
 * Windows, Linux) gets the desktop app, Android gets the Play listing, and the rest gets nothing. iPhone and iPad
 * (also the iPad that says "Macintosh") get nothing: the iOS app is not in the App Store yet.
 */
export function appOfferFor(
  ua: string,
  hints: PlatformHints = {},
): "computer" | "android" | null {
  if (/Android/i.test(ua) || /^android$/i.test(hints.platform ?? ""))
    return "android";
  const { os } = detectPlatform(ua, hints);
  return os === "mac" || os === "windows" || os === "linux" ? "computer" : null;
}

/** navigator.userAgentData: Chromium only, not in TypeScript's DOM types. */
type UserAgentData = {
  platform?: string;
  mobile?: boolean;
  getHighEntropyValues?(hints: string[]): Promise<{ architecture?: string }>;
};

/** appOfferFor with what the browser tells at once (no high-entropy hints: the chip does not matter here). */
export function browserAppOffer(
  nav: Navigator & { userAgentData?: UserAgentData } = navigator,
) {
  return appOfferFor(nav.userAgent, {
    platform: nav.userAgentData?.platform,
    mobile: nav.userAgentData?.mobile,
    touchPoints: nav.maxTouchPoints,
  });
}

/** What the browser can tell, with the chip from Chromium's high-entropy hints when it has them. */
export async function browserPlatform(
  nav: Navigator & { userAgentData?: UserAgentData } = navigator,
): Promise<DownloadPlatform> {
  const data = nav.userAgentData;
  const high = await data
    ?.getHighEntropyValues?.(["architecture"])
    .catch(() => undefined);
  return detectPlatform(nav.userAgent, {
    platform: data?.platform,
    mobile: data?.mobile,
    architecture: high?.architecture,
    touchPoints: nav.maxTouchPoints,
  });
}
