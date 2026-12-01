/** The part of the Web Locks API that `createOnce` uses (a test gives its own). */
export type Locks = {
  request<T>(
    name: string,
    options: { ifAvailable: true },
    callback: (lock: unknown) => Promise<T> | T,
  ): Promise<T>;
};
/** One tab handles each notification event (a message, an alert): the first tab that takes the event's Web Lock. The
 *  other tabs of this browser that got the same event do nothing, so one event makes one sound and one notification.
 *  A focused tab asks at once; the others wait `lead` ms first, so the tab that you look at wins (its toast, or its
 *  silence when you already see the message). The winner holds the lock for `hold` ms, longer than the event takes to
 *  reach the other tabs. Without Web Locks, each tab handles the event. */
export function createOnce(
  options: {
    locks?: Locks;
    wait?: (ms: number) => Promise<void>;
    lead?: number;
    hold?: number;
  } = {},
) {
  const wait =
      options.wait ??
      ((ms: number) => new Promise<void>((done) => setTimeout(done, ms))),
    lead = options.lead ?? 300,
    hold = options.hold ?? 10_000;
  return async function once(
    key: string,
    focused: boolean,
    run: () => void,
  ): Promise<boolean> {
    const locks = options.locks;
    if (!locks) {
      run();
      return true;
    }
    if (!focused) await wait(lead);
    return await locks
      .request(`vb-notify:${key}`, { ifAvailable: true }, async (lock) => {
        if (!lock) return false;
        run();
        await wait(hold);
        return true;
      })
      .catch(() => false);
  };
}
