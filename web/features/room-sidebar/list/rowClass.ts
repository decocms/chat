import { cn } from "../../../lib/studio/cn";
/** A thread's wrapper: it opens when the thread comes in, and closes when it goes out. */
export const wrapClass = (out: boolean, fresh: boolean) =>
  cn(
    "grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
    out
      ? "pointer-events-none grid-rows-[0fr] opacity-0"
      : "grid-rows-[1fr] opacity-100",
    fresh && "animate-row-arrive motion-reduce:animate-none",
  );
export const bodyClass = (centered: boolean) =>
  cn(
    "flex min-w-0 flex-col animate-in duration-150 fade-in motion-reduce:animate-none",
    centered && "flex-1",
  );
