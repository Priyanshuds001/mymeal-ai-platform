/** Analytics (spec 018 part B): how the database's totals are named and drawn. */
const RANGES = { month: 30, quarter: 90, year: 365 } as const;
export type RangeKey = keyof typeof RANGES;

export function rangeOf(asked: string | undefined): { key: RangeKey; days: number } {
  const key: RangeKey = asked === "quarter" || asked === "year" ? asked : "month";
  return { key, days: RANGES[key] };
}

export const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "—");

export const short = (n: number) => (n < 1000 ? String(n) : `${Math.round(n / 100) / 10}k`);

/** The ISO week of a date: the week that holds the year's first Thursday is week 1. */
export function weekName(date: string): string {
  const thursday = new Date(`${date}T00:00:00Z`);
  thursday.setUTCDate(thursday.getUTCDate() + 3 - ((thursday.getUTCDay() + 6) % 7));
  const days = (thursday.getTime() - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / 86_400_000;
  return `W${Math.floor(days / 7) + 1}`;
}

export const monthName = (month: string) => ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(month.slice(5, 7)) - 1];

/** Points from the smallest value at the bottom to the largest at the top. */
export function linePoints(values: number[], width: number, height: number) {
  const max = Math.max(...values, 0);
  const min = Math.min(...values);
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  return values.map((v, i) => ({
    x: values.length > 1 ? i * step : width / 2,
    y: max === min ? (max ? 0 : height) : height - ((v - min) / (max - min)) * height,
  }));
}
