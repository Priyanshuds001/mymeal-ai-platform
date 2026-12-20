/**
 * AC-AUTH-01: an Indian mobile number is +91 followed by 10 digits starting 6 to 9.
 * Returns the number as `+91XXXXXXXXXX`, or null if it is not one. Nothing is sent for a null.
 */
export function normalizeIndianMobile(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^[+\d -]+$/.test(trimmed)) return null;

  let digits = trimmed.replace(/[ -]/g, "");
  if (digits.startsWith("+")) {
    if (!digits.startsWith("+91")) return null;
    digits = digits.slice(3);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}
