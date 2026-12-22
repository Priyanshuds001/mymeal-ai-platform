/** How the cook's Earnings and Payouts screens show money and weeks. Pure rules, no I/O. */
import { formatRupees } from "../billing/plans";

export const payAmount = (paise: number | null) => (paise === null ? "To be set by the admin" : formatRupees(paise));

/** `weeks` holds the visits of days 1-7, 8-14, 15-21, 22-28 and 29 onward. */
export function weekBars(weeks: number[], today: string) {
  const now = Math.min(Math.floor((Number(today.slice(8)) - 1) / 7), 4);
  const shown = weeks[4] || now === 4 ? weeks : weeks.slice(0, 4);
  const most = Math.max(...shown, 1);
  return shown.map((visits, i) => ({ label: `W${i + 1}`, visits, current: i === now, height: Math.round((visits / most) * 50) }));
}
