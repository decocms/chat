import { createRoomLayout } from "../../features/room-layout/controller";
import { createRoomLayoutBrowser } from "../../features/room-layout/browser";

/** The browser of the page, with a document width of its own. */
function fixtureBrowser() {
  const browser = createRoomLayoutBrowser(window),
    storage = browser.storage;
  browser.storage = storage
    ? {
        getItem: () => storage.getItem("vb.room-layout-fixture.docW"),
        setItem: (_key, value) =>
          storage.setItem("vb.room-layout-fixture.docW", value),
      }
    : null;
  return browser;
}

export const labels = {
  documentWidth: "Document width",
  closeDocument: "Close document",
  closeSidebar: "Close sidebar",
  threads: "Threads",
  closeSheet: "Close panel",
  historyUnconfirmed: "Panel Back is unconfirmed.",
  historyRetry: "Retry panel Back",
  animationUnavailable: "Declared stylesheet animation unavailable.",
  reload: "Reload",
};

/** The layout of a room with no room in it, and what the buttons of the page do to it. */
export class LayoutPage {
  capacity = new URL(location.href).searchParams.get("capacity") === "1";
  setupAttention = $state(this.capacity);
  inboxOpen = $state(false);
  rail = $state(false);
  tallHeader = $state(false);
  navigations = $state(0);
  docMode = $state<"preview" | "edit">("preview");
  cancelClicks = $state(0);
  alertOpen = $state(false);
  private active = true;
  owner = createRoomLayout({
    scopeKey: "public-layout-fixture",
    current: () => this.active,
    browser: fixtureBrowser(),
    onDocumentClosed: () => {
      this.docMode = "preview";
    },
  });

  /** Follows the browser's Back until the page goes. */
  listen = () => {
    const pop = () => this.owner.consumePop();
    window.addEventListener("popstate", pop);
    return () => {
      window.removeEventListener("popstate", pop);
      this.dispose();
    };
  };
  dispose = () => {
    this.active = false;
    this.owner.dispose();
  };
  toggleSetup = () => {
    this.setupAttention = !this.setupAttention;
  };
  toggleInbox = () => {
    this.inboxOpen = !this.inboxOpen;
  };
  toggleRail = () => {
    this.rail = !this.rail;
  };
  toggleHeader = () => {
    this.tallHeader = !this.tallHeader;
  };
  toggleDocument = () => this.owner.toggleDocument();
  toggleSidebar = () => this.owner.toggleSidebar();
  openDocument = () => this.owner.openSheet("doc");
  openSidebar = () => this.owner.openSheet("side");
  showDoc = () => this.owner.setPane("doc", { open: true });
  showFiles = () => this.owner.setPane("files", { open: true });
  toggleDoc = () => this.owner.setPane("doc", { open: true, toggle: true });
  toggleFiles = () => this.owner.setPane("files", { open: true, toggle: true });
  pickDoc = () => this.owner.setPane("doc");
  pickFiles = () => this.owner.setPane("files");
  edit = () => {
    this.docMode = "edit";
    this.showDoc();
  };
  cancelEdit = () => {
    this.cancelClicks++;
    this.docMode = "preview";
  };
  ask = () => {
    this.alertOpen = true;
  };
  confirm = () => {
    this.alertOpen = false;
  };
  navigate = () => {
    const { owner } = this;
    owner.closeSheet();
    const run = () => {
      if (!this.active) return;
      owner.beforeNavigation();
      this.navigations++;
      const url = new URL(location.href);
      url.hash = "layout-deferred";
      history.pushState(null, "", url);
    };
    if (!owner.deferNavigation(run)) run();
  };
  pick = () => {
    const replace = this.owner.takeSheetEntry();
    this.owner.beforeNavigation();
    const url = new URL(location.href);
    url.hash = "layout-picked";
    history[replace ? "replaceState" : "pushState"](null, "", url);
  };
}
