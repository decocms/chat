/** The waits (ms) between the tries of readD1. D1 answers "overloaded" for a window of 10 seconds, so together they
 *  are longer than one window (1 s in all was too short on 2026-12-28). A test sets them to 0. */
export const D1_WAITS = [1000, 3000, 7000];

/** Runs a D1 statement again when D1 is busy. Only for a read, or a write that can be applied two times. */
export async function readD1<T>(read: () => Promise<T>): Promise<T> {
  for (const wait of D1_WAITS) {
    try {
      return await read();
    } catch (error) {
      if (!/overloaded|queued for too long|timeout|timed out|reset|network connection lost/i.test(String(error))) throw error;
      console.warn("D1 read again", { error: String(error) });
      await new Promise<void>((r) => setTimeout(r, wait));
    }
  }
  return read();
}
