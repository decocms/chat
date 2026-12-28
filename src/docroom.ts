import { YDurableObjects } from "y-durableobjects";
import type { Env } from "./index";
import { bookStub } from "./rooms";
import { registerDocSocket } from "./docroom-socket";

/**
 * One live co-editing relay per doc (the room's, or an epic's): a Yjs CRDT on a Durable Object, speaking the
 * y-websocket protocol (y-durableobjects owns the protocol, hibernation and update storage). Same pattern as
 * decocms/rituals. The doc is markdown in a Y.Text ("md").
 *
 * Authority: the Y.Doc is live truth while people edit; the Book keeps the markdown mirror (doc / doc:<epic>)
 * that @vibe, agents, read_room and the preview use. Edits here flow to the Book (debounced alarm);
 * @vibe/agent writes flow back in through setText.
 */
export class DocRoom extends YDurableObjects<{ Bindings: Env }> {
  protected registerWebSocket(ws: WebSocket) {
    // 1.0.5's setup and notification listener send without checking readyState.
    // Hibernation can enumerate closing sockets; awareness removal broadcasts
    // while other kicked peers are already closed. Keep actual socket identity
    // for inherited unregister/storage cleanup, and guard every dependency send.
    registerDocSocket(ws, this.sessions, (view) => super.registerWebSocket(view));
  }
  // A socket closing threw a bare "close" 3× on 10/11 (hibernatable WebSocket, no stack): name the DO in the log so the
  // next one says where it came from, and don't let it surface as a Worker exception.
  async webSocketClose(ws: WebSocket) {
    // The provider unregisters sessions; explicitly acknowledge the peer close.
    // Cleanup still runs if the runtime has already completed the handshake.
    try { ws.close(); } catch {}
    try { await super.webSocketClose(ws); } catch (e) { console.error("docroom webSocketClose", String(e)); }
  }
  async webSocketError(ws: WebSocket) {
    try { await super.webSocketError(ws); } catch (e) { console.error("docroom webSocketError", String(e)); }
  }
  protected async onStart() {
    // y-protocols' Awareness starts a setInterval (stale-cursor sweep) in its constructor. A pending timer keeps a
    // Durable Object awake, so every doc ever opened, or touched by an agent's update_doc, stayed in memory for good:
    // ~2.4M s of DocRoom duration in 12 days (Nov 2026), the one line over the Workers Paid plan. The server has no
    // local awareness state to renew, and a closing socket already removes its cursors (unregisterWebSocket).
    // y-protocols 1.0.7 publicly exposes this exact setInterval handle (its .d.ts uses any).
    // Consume it only at the timer API boundary; no cast, handle conversion, or Awareness.destroy().
    clearInterval(this.doc.awareness._checkInterval);
    await super.onStart();
    this.watch();
  }

  private ytext() {
    return this.doc.getText("md");
  }

  /** Called by the Worker before each upgrade: remember which doc this is and seed it once, server-side. */
  async prepare(bookId: string, epic: string, markdown: string) {
    await this.state.storage.put("bind", { bookId, epic });
    if (!(await this.state.storage.get("seeded"))) {
      if (!this.ytext().length && markdown) this.ytext().insert(0, markdown);
      await this.state.storage.put("seeded", 1);
    }
  }

  /** Membership changed: drop every editor. y-websocket reconnects on its own, and the Worker only lets members
   *  back in, so someone removed from the room stops editing its doc at once (not when they close the tab). */
  async kickAll() {
    for (const ws of this.state.getWebSockets()) ws.close(4003, "membership changed");
  }

  /** A deleted "Sala privada" (Book.purgePrivate): the editors go, then every stored update of the doc. */
  async purge() {
    this.purged = true;
    await this.kickAll();
    await this.state.storage.deleteAlarm();
    await this.state.storage.deleteAll();
  }
  // The closing sockets' cleanup would write the doc back (y-durableobjects commits when the last one leaves).
  private purged = false;
  protected async cleanup() {
    if (!this.purged) await super.cleanup();
  }

  /** Replace the text from outside (@vibe / agents): apply only the changed middle so live cursors survive. */
  async setText(markdown: string) {
    const t = this.ytext();
    const cur = t.toString();
    if (cur === markdown) return;
    let a = 0;
    while (a < cur.length && a < markdown.length && cur[a] === markdown[a]) a++;
    await this.state.storage.put("seeded", 1);
    let b = 0;
    while (b < cur.length - a && b < markdown.length - a && cur[cur.length - 1 - b] === markdown[markdown.length - 1 - b]) b++;
    this.doc.transact(() => {
      t.delete(a, cur.length - a - b);
      t.insert(a, markdown.slice(a, markdown.length - b));
    }, "server");
  }

  private watching = false;
  private watch() {
    if (this.watching) return;
    this.watching = true;
    // People's edits reach the Book's markdown mirror 1.5s after the last keystroke (one write per pause).
    this.doc.on("update", (_u: Uint8Array, origin: unknown) => {
      if (origin !== "server") void this.state.storage.setAlarm(Date.now() + 1500);
    });
  }

  async alarm() {
    const bind = await this.state.storage.get<{ bookId: string; epic: string }>("bind");
    if (!bind) return;
    await bookStub(this.env, bind.bookId).docFromYjs(bind.bookId, this.ytext().toString(), bind.epic || undefined);
  }
}
