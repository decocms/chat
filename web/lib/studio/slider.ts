/** Radix's own names for the thumbs of a range, used when no label is given. */
export function thumbName(index: number, total: number) {
  if (total > 2) return `Value ${index + 1} of ${total}`;
  if (total === 2) return index === 0 ? "Minimum" : "Maximum";
  return undefined;
}

/** The values after Page Up or Page Down on one thumb: ten steps, as in Radix, kept between its neighbors. */
export function pageSteps(
  values: number[],
  index: number,
  direction: 1 | -1,
  { min = 0, max = 100, step = 1 },
): number[] {
  const current = values[index];
  if (current === undefined) return values;
  const snapped =
    Math.round((current + direction * 10 * step - min) / step) * step + min;
  const decimals = (String(step).split(".")[1] ?? "").length;
  const next = Number(
    Math.min(
      values[index + 1] ?? max,
      Math.max(values[index - 1] ?? min, snapped),
    ).toFixed(decimals),
  );
  return next === current
    ? values
    : values.map((entry, at) => (at === index ? next : entry));
}
