export const rowClass = (arriving: boolean) =>
  arriving
    ? "grid grid-cols-[minmax(0,1fr)] origin-top animate-row-arrive motion-reduce:animate-none"
    : "grid grid-cols-[minmax(0,1fr)] origin-top";
export const clipClass = (arriving: boolean) =>
  arriving ? "min-h-0 overflow-hidden" : "min-h-0";
