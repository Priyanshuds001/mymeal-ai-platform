/** Which cook screen a notice opens. The words come from the database's fixed sentences. */
export function cookNoticeRoute(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("grocery")) return "/ready-items";
  if (m.includes("new home is waiting")) return "/jobs";
  if (m.includes("your leave")) return "/leave";
  if (m.includes("payout") || m.includes("paid")) return "/earnings";
  if (m.includes("application")) return "/application";
  if (m.includes("meal") || m.includes("visit") || m.includes("home") || m.includes("fasting")) return "/schedule";
  return "/today";
}
