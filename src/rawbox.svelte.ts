export function raw(v: any) { let p = $state.raw(v); return { get props() { return p; }, set props(x) { p = x; } }; }
