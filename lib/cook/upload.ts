/** Which photos the cook app may upload, and where each is kept. The same limits are set on the storage bucket (migration 0044). */
export const MAX_BYTES = 5 * 1024 * 1024;

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const ENDINGS: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** The phone's own type if it gave one, otherwise the file ending. */
export function imageKind(mime: string | null | undefined, uri: string) {
  const type = mime ?? ENDINGS[uri.split(".").pop()?.toLowerCase() ?? ""];
  return type && TYPES[type] ? { mime: type, ext: TYPES[type] } : null;
}

export function uploadProblem(mime: string | null, bytes: number) {
  if (!mime || !TYPES[mime]) return "Choose a JPG, PNG or WebP photo.";
  if (bytes > MAX_BYTES) return "That photo is larger than 5 MB.";
  return bytes > 0 ? null : "That photo is empty.";
}

/** The storage rules let a cook write only under their own id. */
export const filePath = (cookId: string, kind: string, id: string, ext: string) => `${cookId}/${kind}/${id}.${ext}`;
