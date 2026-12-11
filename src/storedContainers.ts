import { record } from "../shared/validation";

function storedJSON(raw: string | null): unknown {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Event dimensions are intentionally opaque. Validate only their object
 * container; preserve nullable/extension fields for the existing aggregators. */
export function eventDimensions(raw: string | null): Record<string, unknown> {
  const value = storedJSON(raw);
  return record(value) ? value : {};
}
