// Android App Links (the native app, decocms/chat-android): /.well-known/assetlinks.json says which signed apps may
// open https://<host>/b/<room> links themselves. Android checks it once, at install, for each host in the app's
// intent filters (android:autoVerify); without it a link still opens the app, through the "Open with" chooser.

/** The Android app's package. */
export const ANDROID_PACKAGE = "cx.deco.android";

/** The debug build's signing certificate (SHA-256): the builds installed by hand while the app has no release key. */
export const ANDROID_DEBUG_CERT = "E0:B7:3F:E8:BE:C8:7E:16:5A:B5:A0:AE:18:64:9F:86:BD:53:0B:CB:6C:E7:1F:3D:C6:B2:88:C7:F6:AF:B9:0C";

const CERT = /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/** The certificates allowed: `ANDROID_APP_CERTS` (comma-separated SHA-256, the release key's and Play's) and the debug one. */
export function androidCerts(env: { ANDROID_APP_CERTS?: string }): string[] {
  const extra = (env.ANDROID_APP_CERTS ?? "")
    .split(",")
    .map((cert) => cert.trim().toUpperCase())
    .filter((cert) => CERT.test(cert));
  return [...new Set([...extra, ANDROID_DEBUG_CERT])];
}

/** The body of /.well-known/assetlinks.json. */
export function assetLinks(env: { ANDROID_APP_CERTS?: string }) {
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: androidCerts(env) },
    },
  ];
}
