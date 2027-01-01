import { tick } from "svelte";
import type { ChatBridge } from "../../../app/chatTypes";
import { briefKey, canSettle, type BriefKey, type SettleKind } from "../brief";
import type { BriefTriage } from "../day/triage.svelte";
import { TriageReply } from "./reply.svelte";
import { SnoozeMenu } from "./snooze.svelte";
import { Swipe } from "./swipe.svelte";

/** The focus mode: the item on screen, what it lets you do, and the keys. */
export class TriageScreen {
  /** The dialog: it has the focus while no field does. */
  root = $state.raw<HTMLElement | null>(null);
  triage: BriefTriage;
  reply: TriageReply;
  snooze: SnoozeMenu;
  swipe: Swipe;
  /** The item that is drawn. */
  #shown: string | null = null;
  #vb: () => ChatBridge;
  item = $derived.by(() => this.triage.items[this.triage.at] ?? null);
  row = $derived.by(() => this.item?.row ?? null);
  did = $derived.by(() => this.item?.did ?? null);
  constructor(triage: BriefTriage, vb: () => ChatBridge) {
    this.triage = triage;
    this.#vb = vb;
    $effect(() => void tick().then(() => this.root?.focus()));
    this.snooze = new SnoozeMenu((until) =>
      triage.actions.settle("snoozed", until),
    );
    this.swipe = new Swipe((by) => this.#step(by));
    this.reply = new TriageReply(this);
    // A new item starts clean.
    $effect(() => {
      const key = this.item?.key ?? null;
      if (key === this.#shown) return;
      this.#shown = key;
      this.reply.on = false;
      this.snooze.close();
    });
  }
  /** The Inbox chat's formatting (names, times, copy). */
  get vb() {
    return this.#vb();
  }
  #step(by: 1 | -1) {
    const { items, at, actions } = this.triage;
    if (items[at + by]) actions.go(at + by);
  }
  next = () => this.#step(1);
  previous = () => this.#step(-1);
  /** What this item lets you do: on one settled here, any other action (canSettle). Nothing while its last action is on
   *  its way. */
  can(kind: SettleKind) {
    return !this.triage.saving && canSettle(this.did, kind);
  }
  /** R: only while the item is open. */
  get canReply() {
    return !this.did && !this.triage.saving;
  }
  /** M: only on what looks done. */
  get canKeep() {
    return this.row?.group === "done" && this.can("kept");
  }
  conclude = () => {
    if (this.can("done")) this.triage.actions.settle("done");
  };
  dismiss = () => {
    if (this.can("dismissed")) this.triage.actions.settle("dismissed");
  };
  keep = () => {
    if (this.canKeep) this.triage.actions.settle("kept");
  };
  answer = () => {
    if (this.canReply) void this.reply.start();
  };
  #act(key: BriefKey) {
    if (key === "j") this.next();
    else if (key === "k") this.previous();
    else if (key === "e") this.conclude();
    else if (key === "d") this.dismiss();
    else if (key === "m") this.keep();
    else if (key === "r") this.answer();
    else if (key === "s" && this.can("snoozed")) this.snooze.toggle();
  }
  /** Capture: while the triage is open its keys are its own, before the chat and the sidebar's lists see them. */
  key = (event: KeyboardEvent) => {
    const run = this.#runOf(event);
    if (event.defaultPrevented || !run) return;
    event.preventDefault();
    event.stopPropagation();
    run();
  };
  #runOf(event: KeyboardEvent): (() => void) | null {
    const { snooze, triage } = this;
    if (snooze.open && !snooze.picking && ["1", "2", "3"].includes(event.key))
      return () => snooze.choose(Number(event.key));
    // The reply field and the snooze menu close first.
    if (event.key === "Escape")
      return snooze.open || this.reply.on ? null : triage.actions.exit;
    const arrow = ARROWS[event.key];
    const key = briefKey(arrow ? asKey(event, arrow) : event);
    return !key || key === "t" || key === "enter" ? null : () => this.#act(key);
  }
}

const ARROWS: Record<string, BriefKey> = { ArrowRight: "j", ArrowLeft: "k" };
/** An arrow as the letter that does the same, with the same modifiers and the same field. */
const asKey = (event: KeyboardEvent, key: BriefKey) => ({
  key,
  altKey: event.altKey,
  ctrlKey: event.ctrlKey,
  metaKey: event.metaKey,
  target: event.target,
});
