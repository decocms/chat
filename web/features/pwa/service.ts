import type { Message, Room } from "../../../shared/room";
import { createCell } from "../../lib/cell.svelte";
import { createPushApi, withPushEndpointLock } from "../notifications/api";
import { createPushReconciler } from "../notifications/reconcile";
import { notificationPolicy } from "../notifications/policy";
import { flatText } from "../../../shared/inline";
import { createChime } from "../notifications/audio";
import {
  ASKED_KEY,
  NOTIFY_KEY,
  SOUND_KEY,
  notificationOffer,
  readAsked,
  deviceStorage,
  enableDeviceNotifications,
  readDeviceAlerts,
  saveDeviceAlert,
  type EnableOutcome,
  type Permission,
} from "../notifications/device";
import {
  installEvent,
  installOutcome,
  platform,
  storeForVisit,
  storedForVisit,
  type InstallEvent,
} from "./platform";
import {
  existingPushRegistration,
  pushRegistration,
  keyBytes,
} from "./registration";
/** The phone's app offer was closed in this visit (sessionStorage, see installOffer): it shows again next visit. */
const OFFER_OFF = "vb.playOff";
const currentPermission = (): Permission =>
  "Notification" in window ? Notification.permission : "unsupported";
const pushSupported = () =>
  "serviceWorker" in navigator && "PushManager" in window;
export function createPwaService() {
  const storage = deviceStorage();
  const state = createCell({
    ...platform(),
    pushSupported: pushSupported(),
    permission: currentPermission(),
    // This device's two switches (see notifications/device.ts).
    ...readDeviceAlerts(storage, currentPermission()),
    dismissed: storedForVisit(OFFER_OFF),
    /** This device had its one notifications offer (see notificationOffer). */
    asked: readAsked(storage),
    canInstall: false,
    steps: false,
    installBusy: false,
    error: "",
    /** The Notifications switch is turning on: permission, subscription, test. */
    enabling: false,
  });
  const markAsked = () => {
    try {
      storage?.setItem(ASKED_KEY, "1");
    } catch {
      // Private mode: the offer stays hidden for this page anyway.
    }
    state.update((value) => ({ ...value, asked: true }));
  };
  const api = createPushApi();
  const endpointApi = withPushEndpointLock(api);
  const push = createPushReconciler(endpointApi, {
    matchesKey: (sub, key) => {
      const bytes = sub.options?.applicationServerKey;
      if (!bytes) return true;
      const actual = new Uint8Array(bytes),
        desired = keyBytes(key);
      return (
        actual.length === desired.length &&
        actual.every((byte, index) => byte === desired[index])
      );
    },
    get: async () =>
      (await existingPushRegistration())?.pushManager.getSubscription() ?? null,
    subscribe: async (key) =>
      (await pushRegistration()).pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(key),
      }),
  });
  const sound = createChime();
  let accountRevision = 0;
  let active = true,
    account: string | null = null,
    leaving = false,
    installed = false,
    install: InstallEvent | null = null;
  const observed = new Set<string>();
  const observedActivity = new Set<string>();
  const supported = () => pushSupported() && !state.peek().iosWeb;
  const refresh = () => {
    if (active)
      state.update((value) => ({
        ...value,
        ...platform(),
        standalone: installed || platform().standalone,
        pushSupported: pushSupported(),
        permission: currentPermission(),
      }));
  };
  const sync = () => {
    refresh();
    if (!active || !account || leaving || !supported())
      return Promise.resolve();
    const value = state.peek();
    // The push endpoint exists only while the Notifications switch is on.
    return push.set(
      account,
      value.permission === "granted" && value.notifications,
    );
  };
  const storageChange = (event: StorageEvent) => {
    if (
      event.key !== NOTIFY_KEY &&
      event.key !== SOUND_KEY &&
      event.key !== ASKED_KEY
    )
      return;
    state.update((value) => ({
      ...value,
      ...readDeviceAlerts(storage, value.permission),
      asked: readAsked(storage),
    }));
    void sync();
  };
  const visible = () => {
    if (!document.hidden) void sync();
  };
  const beforeInstall = (event: Event) => {
    if (!active || state.peek().ios || !installEvent(event)) return;
    event.preventDefault();
    install = event;
    state.update((value) => ({ ...value, canInstall: true }));
  };
  const appInstalled = () => {
    installed = true;
    install = null;
    refresh();
    state.update((value) => ({ ...value, canInstall: false }));
  };
  const display = matchMedia("(display-mode: standalone)"),
    coarse = matchMedia("(pointer: coarse)");
  window.addEventListener("beforeinstallprompt", beforeInstall);
  window.addEventListener("appinstalled", appInstalled);
  window.addEventListener("storage", storageChange);
  document.addEventListener("visibilitychange", visible);
  display.addEventListener("change", refresh);
  coarse.addEventListener("change", refresh);
  const updateWorker = () => {
    void existingPushRegistration()
      .then((reg) => reg?.update())
      .catch(() => {
        if (active)
          state.update((value) => ({ ...value, error: "worker-update" }));
      });
  };
  import.meta.hot?.on("vb:pwa-worker", updateWorker);
  return {
    state,
    push: push.state,
    account(email: string) {
      if (!active || leaving || account === email) return;
      account = email;
      accountRevision++;
      observed.clear();
      observedActivity.clear();
      state.update((value) => ({ ...value, enabling: false, error: "" }));
      void sync();
    },
    refresh: sync,
    /** The Notifications switch. On: ask, subscribe, send a test. Off: remove this device's endpoint. */
    async setNotifications(on: boolean) {
      if (!active || leaving) return;
      if (!on) {
        markAsked();
        const persisted = saveDeviceAlert(storage, NOTIFY_KEY, false);
        state.update((value) => ({
          ...value,
          notifications: false,
          enabling: false,
          error: persisted ? "" : "storage",
        }));
        await sync();
        return;
      }
      if (state.peek().enabling) return;
      const epoch = accountRevision;
      const live = () => active && !leaving && epoch === accountRevision;
      state.update((value) => ({ ...value, enabling: true, error: "" }));
      let outcome: EnableOutcome;
      try {
        outcome = await enableDeviceNotifications({
          permission: currentPermission,
          request: () => Notification.requestPermission(),
          save: () => {
            const persisted = saveDeviceAlert(storage, NOTIFY_KEY, true);
            state.update((value) => ({
              ...value,
              permission: currentPermission(),
              notifications: true,
              error: persisted ? "" : "storage",
            }));
          },
          subscribe: async () => {
            await sync();
            return push.state.peek().status;
          },
          wanted: () => live() && state.peek().notifications,
          endpoint: async () => {
            const reg = await existingPushRegistration();
            return (await reg?.pushManager.getSubscription())?.endpoint ?? null;
          },
          test: async (endpoint) => (await api.test(endpoint)).sent,
        });
      } catch {
        outcome = "failed";
      }
      if (!active) return;
      refresh();
      state.update((value) => ({
        ...value,
        enabling: false,
        error:
          live() && outcome === "failed" && value.notifications
            ? "enable"
            : value.error === "storage"
              ? "storage"
              : "",
      }));
    },
    /** "Try again" after a failed turn-on: the same path; the switch stays on. */
    retry() {
      if (state.peek().notifications) void this.setNotifications(true);
      else void sync();
    },
    /** Something in a room you do not have open is for you (a DM, a mention, your agent asks): the same chime as a
     *  message in the open room. With several tabs open, only the tab that takes the lock plays it. */
    alert() {
      if (!active || leaving || !account || !state.peek().sound) return;
      const locks =
        typeof navigator === "undefined" ? undefined : navigator.locks;
      if (!locks) return sound.play();
      void locks
        .request("vb-chime", { ifAvailable: true }, async (lock) => {
          if (!lock || !active) return;
          sound.play();
          // Hold the lock while the chime plays, so the other tabs that got the same alert stay quiet.
          await new Promise((done) => setTimeout(done, 1500));
        })
        .catch(() => {});
    },
    /** The Sound switch (the in-app chime). Turning it on plays the chime once; that click unlocks audio. */
    setSound(on: boolean) {
      if (!active || leaving) return;
      const persisted = saveDeviceAlert(storage, SOUND_KEY, on);
      state.update((value) => ({
        ...value,
        sound: on,
        error: persisted ? value.error : "storage",
      }));
      if (on) {
        sound.unlock();
        sound.play();
      }
    },
    /** The one notifications offer of this device: from the banner's button or the first send. Call it from the gesture. */
    askNotifications() {
      if (!active || leaving || !account) return;
      markAsked();
      void this.setNotifications(true);
    },
    /** The banner's ×: no offer on this device again. Settings still has the switch. */
    skipNotifications() {
      if (!active || leaving) return;
      markAsked();
    },
    /** The composer's send gesture: ask once if this device never chose. */
    offerOnSend() {
      if (active && !leaving && account && notificationOffer(state.peek()))
        this.askNotifications();
    },
    dismissInstall() {
      if (!active || leaving) return;
      storeForVisit(OFFER_OFF, true);
      state.update((value) => ({ ...value, dismissed: true }));
    },
    async install() {
      if (!active || leaving || state.peek().installBusy) return;
      const event = install;
      if (!event) {
        state.update((value) => ({ ...value, steps: !value.steps }));
        return;
      }
      install = null;
      state.update((value) => ({
        ...value,
        installBusy: true,
        error: "",
        canInstall: false,
      }));
      try {
        await event.prompt();
        const outcome = installOutcome(await event.userChoice);
        if (active && outcome === "accepted") {
          installed = true;
          refresh();
        }
      } catch {
        if (active) state.update((value) => ({ ...value, error: "install" }));
      } finally {
        if (active) state.update((value) => ({ ...value, installBusy: false }));
      }
    },
    notify(
      message: Message,
      room: Room,
      thread: string,
      target: (handle: string) => string | null | undefined,
      /** The notification's whole title (shared/notificationTitle.ts): "Ana · Produto", "Agente · Produto", "Ana" in a DM. */
      title: (message: Message) => string,
      /** A click on the notification: the room opens at its thread, at what you last read (decocms/chat#1403, Hugo). */
      open: (message: Message) => void,
      activity?: { chime: boolean },
    ) {
      if (!active || leaving || account !== room.me) return;
      const key = `${room.id}:${message.id}`;
      const notices = activity ? observedActivity : observed;
      if (notices.has(key)) return;
      notices.add(key);
      if (notices.size > 500) notices.delete(notices.values().next().value!);
      const alerts = state.peek();
      const policy = activity
        ? {
            chime: activity.chime && alerts.sound,
            browser: document.hidden && alerts.notifications,
          }
        : notificationPolicy(
            message,
            room,
            thread,
            document.hidden,
            alerts,
            target,
          );
      if (policy.chime) {
        if (activity) this.alert();
        else sound.play();
      }
      if (policy.browser && state.peek().permission === "granted") {
        const tag = activity
          ? `vb-activity-${room.id}-${message.thread}`
          : `vb-${room.id}`;
        try {
          const notification = new Notification(title(message), {
            body: (flatText(message.text) || "📎").slice(0, 180),
            tag,
            icon: "/apple-touch-icon.png?v=deco",
          });
          notification.onclick = () => {
            if (active) {
              window.focus();
              open(message);
            }
            notification.close();
          };
        } catch {
          // Mobile browsers require the shared worker's notification API.
          const epoch = accountRevision;
          void pushRegistration()
            .then(async (reg) => {
              if (!active || leaving || epoch !== accountRevision) return;
              await reg.showNotification(title(message), {
                body: (flatText(message.text) || "📎").slice(0, 180),
                tag,
                icon: "/apple-touch-icon.png?v=deco",
                data: {
                  url: `/b/${room.id}${message.thread && message.thread !== "main" ? `?t=${encodeURIComponent(message.thread)}` : ""}#m${message.id}`,
                },
              });
            })
            .catch(() => {
              if (active && !leaving && epoch === accountRevision)
                state.update((value) => ({ ...value, error: "foreground" }));
            });
        }
      }
    },
    async beforeLogout() {
      leaving = true;
      accountRevision++;
      if (!("serviceWorker" in navigator) || !("PushManager" in window))
        return { local: true, settled: true, confirmed: true };
      return await push.beforeLogout();
    },
    dispose() {
      active = false;
      push.dispose();
      sound.dispose();
      window.removeEventListener("beforeinstallprompt", beforeInstall);
      window.removeEventListener("appinstalled", appInstalled);
      window.removeEventListener("storage", storageChange);
      document.removeEventListener("visibilitychange", visible);
      display.removeEventListener("change", refresh);
      coarse.removeEventListener("change", refresh);
      import.meta.hot?.off("vb:pwa-worker", updateWorker);
    },
  };
}
export type PwaService = ReturnType<typeof createPwaService>;
