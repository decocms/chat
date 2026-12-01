import { get, writable } from "svelte/store";
import type { Message, Room } from "../../../shared/room";
import { createPushApi, withPushEndpointLock } from "../notifications/api";
import { createPushReconciler } from "../notifications/reconcile";
import { notificationPolicy } from "../notifications/policy";
import { createChime } from "../notifications/audio";
import { createOnce } from "../notifications/once";
import {
  messagePath,
  notificationText,
} from "../../../shared/notificationTitle";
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
  store,
  stored,
  type InstallEvent,
} from "./platform";
import {
  existingPushRegistration,
  pushRegistration,
  keyBytes,
} from "./registration";
const currentPermission = (): Permission =>
  "Notification" in window ? Notification.permission : "unsupported";
const pushSupported = () =>
  "serviceWorker" in navigator && "PushManager" in window;
/** You look at the app now: a toast tells you, not a browser notification. */
const focusedNow = () => !document.hidden && document.hasFocus();
/** What sounded, on screen while you look at the app (NotificationToast): a click opens `url`. */
export type NotificationToast = {
  key: string;
  title: string;
  body: string;
  url: string;
};
/** An alert from another room (src/book.ts notify, the `/ws-me` notice). */
export type RoomAlert = {
  book: string;
  title?: string;
  body?: string;
  url?: string;
  msg?: number;
  sound?: 0 | 1;
};
export function createPwaService() {
  const storage = deviceStorage();
  const state = writable({
    ...platform(),
    pushSupported: pushSupported(),
    permission: currentPermission(),
    // This device's two switches (see notifications/device.ts).
    ...readDeviceAlerts(storage, currentPermission()),
    dismissed: stored("vb.pwaOff"),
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
  const once = createOnce({
    locks: typeof navigator === "undefined" ? undefined : navigator.locks,
  });
  const toast = writable<NotificationToast | null>(null);
  /** Opens a notification's message: the app's own navigation once the application sets it (setOpen). */
  let open = (url: string) => location.assign(url);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const showToast = (value: NotificationToast) => {
    clearTimeout(toastTimer);
    toast.set(value);
    toastTimer = setTimeout(
      () => toast.update((current) => (current === value ? null : current)),
      8000,
    );
  };
  let accountRevision = 0;
  /** A browser notification from this tab. The chime is its sound: the notification itself is silent, so one event
   *  makes one sound. A click opens the message. */
  const showBrowser = (
    text: { title: string; body: string },
    url: string,
    tag: string,
  ) => {
    const options = {
      body: text.body,
      tag,
      icon: "/apple-touch-icon.png",
      silent: true,
      data: { url },
    };
    try {
      const notification = new Notification(text.title, options);
      notification.onclick = () => {
        if (active) {
          window.focus();
          open(url);
        }
        notification.close();
      };
    } catch {
      // Mobile browsers require the shared worker's notification API.
      const epoch = accountRevision;
      void pushRegistration()
        .then(async (reg) => {
          if (!active || leaving || epoch !== accountRevision) return;
          await reg.showNotification(text.title, options);
        })
        .catch(() => {
          if (active && !leaving && epoch === accountRevision)
            state.update((value) => ({ ...value, error: "foreground" }));
        });
    }
  };
  let active = true,
    account: string | null = null,
    leaving = false,
    installed = false,
    install: InstallEvent | null = null;
  const observed = new Set<string>();
  const supported = () => pushSupported() && !get(state).iosWeb;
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
    const value = get(state);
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
      event.key !== ASKED_KEY &&
      event.key !== "vb.pwaOff"
    )
      return;
    state.update((value) => ({
      ...value,
      ...readDeviceAlerts(storage, value.permission),
      dismissed: stored("vb.pwaOff"),
      asked: readAsked(storage),
    }));
    void sync();
  };
  const visible = () => {
    if (!document.hidden) void sync();
  };
  const beforeInstall = (event: Event) => {
    if (!active || get(state).ios || !installEvent(event)) return;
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
      if (get(state).enabling) return;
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
            return get(push.state).status;
          },
          wanted: () => live() && get(state).notifications,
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
      if (get(state).notifications) void this.setNotifications(true);
      else void sync();
    },
    /** A DM's call rings (IncomingCall, its card on screen): the chime. With several tabs open, only the tab that takes
     *  the lock plays it. */
    ring() {
      if (!active || leaving || !account || !get(state).sound) return;
      const locks =
        typeof navigator === "undefined" ? undefined : navigator.locks;
      if (!locks) return sound.play();
      void locks
        .request("vb-chime", { ifAvailable: true }, async (lock) => {
          if (!lock || !active) return;
          sound.play();
          // Hold the lock while the chime plays, so the other tabs that got the same ring stay quiet.
          await new Promise((done) => setTimeout(done, 1500));
        })
        .catch(() => {});
    },
    /** Something in a room you do not have open is for you (a DM, a mention, your agent asks). While you look at the
     *  app: a toast with where and who, and the chime when a person (or your own Claude's question) wants you. Else
     *  the web push of the same event (service worker) is the notification, so this tab stays quiet; a device
     *  without the push shows a browser notification from one tab instead. */
    alert(notice: RoomAlert) {
      if (!active || leaving || !account || !notice.title || !notice.url)
        return;
      const focused = focusedNow(),
        device = get(state);
      // Not focused, with the web push on: the push is the notification. Without it (no push on this device, or it
      // failed), this tab shows one, if the person allowed notifications. No visible source, no sound.
      const browser =
        !focused &&
        device.notifications &&
        device.permission === "granted" &&
        get(push.state).status !== "on";
      if (!focused && !browser) return;
      const value = {
        key: `${notice.book}:${notice.msg ?? notice.url}`,
        title: notice.title,
        body: notice.body ?? "",
        url: notice.url,
      };
      void once(value.key, focused, () => {
        if (!active || leaving) return;
        if (notice.sound && get(state).sound) sound.play();
        if (focused) showToast(value);
        else showBrowser(value, value.url, `vb-${notice.book}`);
      });
    },
    toast: { subscribe: toast.subscribe },
    setOpen(value: (url: string) => void) {
      open = value;
    },
    /** A click on the toast: its message, in its room and thread. */
    openToast(value: NotificationToast) {
      clearTimeout(toastTimer);
      toast.set(null);
      if (active && !leaving) open(value.url);
    },
    dismissToast() {
      clearTimeout(toastTimer);
      toast.set(null);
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
      if (active && !leaving && account && notificationOffer(get(state)))
        this.askNotifications();
    },
    dismissInstall() {
      if (!active || leaving) return;
      store("vb.pwaOff", true);
      state.update((value) => ({ ...value, dismissed: true }));
    },
    async install() {
      if (!active || leaving || get(state).installBusy) return;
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
      /** Who wrote, short (shared/notificationTitle.ts notificationSender): "Ana", "Agente", "@vibe". */
      sender: (message: Message) => string,
      /** The room's name for the title; null in a DM (the title is who wrote). */
      roomTitle: string | null,
      /** A thread's name for the title; null for the main thread. */
      threadTitle: (thread: string) => string | null,
    ) {
      const key = `${room.id}:${message.id}`;
      if (!active || leaving || account !== room.me || observed.has(key))
        return;
      observed.add(key);
      if (observed.size > 500) observed.delete(observed.values().next().value!);
      const focused = focusedNow();
      const policy = notificationPolicy(
        message,
        room,
        thread,
        focused,
        { ...get(state), granted: get(state).permission === "granted" },
        target,
      );
      if (!policy.seen && !policy.show) return;
      const text = notificationText({
        room: roomTitle,
        thread: threadTitle(message.thread),
        sender: sender(message),
        text: message.text,
      });
      const url = messagePath(room.id, message.thread, message.id);
      void once(key, focused, () => {
        if (!active || leaving || policy.seen) return;
        if (policy.sound) sound.play();
        if (policy.show === "toast") return showToast({ key, ...text, url });
        showBrowser(text, url, `vb-${room.id}`);
      });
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
      clearTimeout(toastTimer);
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
