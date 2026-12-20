export type PinCheck = { ok: true } | { ok: false; reason: "format" | "obvious" };

/**
 * AC-AUTH-12: a cook PIN is exactly 4 ASCII digits and not an obvious one (all the same digit, or a straight
 * run up or down). The database applies the same rule in `set_cook_pin`.
 */
export function validatePin(pin: string): PinCheck {
  if (!/^[0-9]{4}$/.test(pin)) return { ok: false, reason: "format" };
  const d = [...pin].map(Number);
  const steps = d.slice(1).map((x, i) => x - d[i]);
  const allSame = steps.every((s) => s === 0);
  const runUp = steps.every((s) => s === 1);
  const runDown = steps.every((s) => s === -1);
  return allSame || runUp || runDown ? { ok: false, reason: "obvious" } : { ok: true };
}
