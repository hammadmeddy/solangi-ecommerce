/**
 * One spelling for a Pakistani mobile number, so the same person always
 * matches the same account however they type it:
 *   "+92 334 2266200", "92-334-2266200", "3342266200", "0334 2266200" → "03342266200"
 * Anything that isn't a Pakistani mobile is returned with only spaces,
 * dashes, dots and brackets removed.
 */
export function normalizePhone(raw: string) {
  const compact = raw.trim().replace(/[\s\-().]/g, "");
  const digits = compact.replace(/^\+/, "");
  if (/^923\d{9}$/.test(digits)) return `0${digits.slice(2)}`;
  if (/^00923\d{9}$/.test(digits)) return `0${digits.slice(4)}`;
  if (/^3\d{9}$/.test(digits)) return `0${digits}`;
  return compact;
}
