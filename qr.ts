/**
 * QR Code validation and parsing module.
 *
 * All official company QR codes must contain the secret token.
 * Prefix determines the QR type:
 *   EMP-... → Employee ID card
 *   PAT-... → Pattern card
 *
 * The secret is stripped before storing or displaying any value,
 * so it never appears in the UI, logs, or localStorage.
 */

const SECRET = "ASS42?";

export type QRType = "employee" | "pattern" | "unknown";

export interface ParsedQR {
  /** Raw value as decoded from the QR code (never shown in UI) */
  raw: string;
  /** Secret was present — QR is an official company code */
  valid: boolean;
  /** Type determined by prefix */
  type: QRType;
  /** Display-safe ID with the secret stripped out */
  displayId: string;
}

/**
 * Strip the secret token (and any separating dash/underscore before it)
 * from the raw QR value, returning only the clean identifier.
 */
function stripSecret(raw: string): string {
  // Remove "-ASS42?" / "_ASS42?" / "ASS42?" (case-insensitive)
  return raw
    .replace(new RegExp(`[-_]?${escapeRegex(SECRET)}`, "gi"), "")
    .trim();
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Parse a raw QR code string and return its validity, type, and
 * the display-safe identifier (secret stripped).
 */
export function parseQRCode(raw: string): ParsedQR {
  const upperRaw = raw.toUpperCase();
  const valid = upperRaw.includes(SECRET.toUpperCase());
  const displayId = stripSecret(raw);
  const upperDisplay = displayId.toUpperCase();

  let type: QRType = "unknown";
  if (upperDisplay.startsWith("EMP")) type = "employee";
  else if (upperDisplay.startsWith("PAT")) type = "pattern";

  return { raw, valid, type, displayId };
}

/**
 * Convenience: returns true if raw value is a valid company employee QR code.
 */
export function isValidEmployeeQR(raw: string): boolean {
  const p = parseQRCode(raw);
  return p.valid && p.type === "employee";
}

/**
 * Convenience: returns true if raw value is a valid company pattern QR code.
 */
export function isValidPatternQR(raw: string): boolean {
  const p = parseQRCode(raw);
  return p.valid && p.type === "pattern";
}
