import { toSessionUser } from "./session-user";
import type { SessionUser } from "./types";

type Row = Parameters<typeof toSessionUser>[0];
type AuthAnswer = { data: { user: { id: string } | null }; error: { status?: number } | null };

/** Nobody is signed in only when the server says so. With no network, or a server fault, it cannot be told (MYAI-067). */
export async function readWho(getUser: () => PromiseLike<AuthAnswer>, readRow: (id: string) => PromiseLike<{ data: Row; error: unknown }>): Promise<SessionUser | null | "unreachable"> {
  try {
    const { data, error } = await getUser();
    if (error) return !error.status || error.status === 429 || error.status >= 500 ? "unreachable" : null;
    if (!data.user) return null;
    const row = await readRow(data.user.id);
    return row.error ? "unreachable" : toSessionUser(row.data);
  } catch {
    return "unreachable";
  }
}
