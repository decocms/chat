// Universal links (the iOS app, decocms/chat-ios): /.well-known/apple-app-site-association says that the app may open
// https://<host>/b/<room> links itself. It does nothing until a build has the entitlement `applinks:<host>`
// (Associated Domains). Apple's CDN reads it, with no session and no redirect, and can keep it for a day.

/** `<Apple team id>.<bundle id>` of the iOS app. */
export const IOS_APP_ID = "V8H62PWVV9.cx.deco.ios";

/** Only room links: the sign-in, invite and OAuth callback pages (/auth, /oauth) stay in the browser. */
export const appSiteAssociation = {
  applinks: { details: [{ appIDs: [IOS_APP_ID], components: [{ "/": "/b/*" }] }] },
};
