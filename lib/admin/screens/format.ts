const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const parts = (date: string) => date.split("-").map(Number) as [number, number, number];
const utc = (date: string) => {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d));
};

export function addDays(date: string, n: number): string {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 0 is Monday. */
export const weekday = (date: string) => (utc(date).getUTCDay() + 6) % 7;
export const weekStartOf = (date: string) => addDays(date, -weekday(date));

/** "21 Dec" */
export function dayMonth(date: string): string {
  const [, m, d] = parts(date);
  return `${d} ${MONTHS[m - 1].slice(0, 3)}`;
}

/** "Mon 14" */
export const columnDay = (date: string) => `${DAYS[weekday(date)]} ${parts(date)[2]}`;

/** "14 to 20 December", or "30 November to 6 December" across months. */
export function weekLabel(start: string): string {
  const end = addDays(start, 6);
  const [, m1, d1] = parts(start);
  const [, m2, d2] = parts(end);
  return m1 === m2 ? `${d1} to ${d2} ${MONTHS[m2 - 1]}` : `${d1} ${MONTHS[m1 - 1]} to ${d2} ${MONTHS[m2 - 1]}`;
}

/** "18:30" is "6:30 pm". */
export function visitTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

const inIndia = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString();
/** The India date of an ISO time. */
export const indiaDate = (iso: string) => inIndia(iso).slice(0, 10);
export const indiaTime = (iso: string) => visitTime(inIndia(iso).slice(11, 16));

export const capital = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
