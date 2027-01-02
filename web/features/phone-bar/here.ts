import { getContext, setContext } from "svelte";

const KEY = Symbol("phone-bar");
/** This room is on a phone, for a person who has the phone's bottom bar (flag.ts). */
export const providePhoneBar = (on: () => boolean) => setContext(KEY, on);
/** What a view inside the room asks. Outside a room, and without the bar, it is off. */
export const phoneBarHere = () =>
  getContext<(() => boolean) | undefined>(KEY) ?? (() => false);
