import type { FormLike } from "./form";
import type { Values } from "./values";

/**
 * A form made from field values, for the native apps (spec 012). The web hands the rules a browser `FormData`; a phone keeps its answers
 * as `Values` (field name to a list of strings), and this makes them look the same to the parsers in `form.ts`.
 *
 * A text field holds `[""]` when empty, so `has` is true for it, as it is for an empty text box on the web. A ticked box holds a value,
 * an unticked one is `[]` or missing, so `has` is false and `get` is null, as for an unchecked box on the web.
 */
export function formLikeFrom(values: Values): FormLike {
  const own = (k: string): string[] => (Object.hasOwn(values, k) && Array.isArray(values[k]) ? values[k] : []);
  return {
    get: (k) => own(k)[0] ?? null,
    getAll: (k) => [...own(k)],
    has: (k) => own(k).length > 0,
  };
}
