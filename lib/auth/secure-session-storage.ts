/**
 * AC-NAT-02, 05: where the phone keeps the signed-in session. The phone's secure store (Keychain on iPhone, Keystore on Android)
 * only accepts short values (about 2 KB), and a Supabase session is longer, so a long value is split into pieces and put back together.
 * `removeItem` deletes every piece, so signing out leaves nothing of the session on the phone.
 * It takes the secure store as an argument (expo-secure-store in the app, a fake in tests) and imports nothing else.
 */
export interface SecureKeyValue {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

/** The shape Supabase's auth client expects for its `storage` option. */
export interface SessionStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** 680 characters is at most 2,040 bytes even if every character takes three bytes, under the 2,048-byte limit. */
const PIECE_CHARS = 680;
const META_PREFIX = "pieces:";

/** The secure store only allows letters, digits, dot, dash and underscore in a key. */
const safe = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, "_");

export function createSessionStorage(store: SecureKeyValue, pieceChars: number = PIECE_CHARS): SessionStorage {
  const pieceKey = (k: string, i: number) => `${safe(k)}.p${i}`;

  async function pieceCount(k: string): Promise<number> {
    const meta = await store.getItemAsync(safe(k));
    if (!meta || !meta.startsWith(META_PREFIX)) return 0;
    const n = Number(meta.slice(META_PREFIX.length));
    return Number.isInteger(n) && n > 0 ? n : 0;
  }

  async function dropPieces(k: string, from: number, to: number) {
    for (let i = from; i < to; i++) await store.deleteItemAsync(pieceKey(k, i));
  }

  return {
    async getItem(k) {
      const n = await pieceCount(k);
      if (n === 0) return null;
      let out = "";
      for (let i = 0; i < n; i++) {
        const piece = await store.getItemAsync(pieceKey(k, i));
        if (piece === null) return null;
        out += piece;
      }
      return out;
    },

    async setItem(k, value) {
      const before = await pieceCount(k);
      const pieces: string[] = [];
      for (let i = 0; i < value.length; i += pieceChars) pieces.push(value.slice(i, i + pieceChars));
      if (pieces.length === 0) pieces.push("");
      for (let i = 0; i < pieces.length; i++) await store.setItemAsync(pieceKey(k, i), pieces[i]);
      await store.setItemAsync(safe(k), `${META_PREFIX}${pieces.length}`);
      await dropPieces(k, pieces.length, before);
    },

    async removeItem(k) {
      const n = await pieceCount(k);
      await dropPieces(k, 0, n);
      await store.deleteItemAsync(safe(k));
    },
  };
}
