import type { Transaction } from "../types/scanner";

const STORAGE_KEY = "qr_pattern_transactions";

export function getAllTransactions(): Transaction[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as Transaction[];
  } catch {
    return [];
  }
}

export function saveTransactions(transactions: Transaction[]): void {
  const existing = getAllTransactions();
  const merged = [...existing, ...transactions];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
}

export function clearAllTransactions(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function generateTransactionId(): string {
  return `txn_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function generateSessionId(): string {
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Returns the most recent recorded action for a pattern ("TAKE" | "RETURN"),
 * or null if no history exists for it.
 * "TAKE" means the pattern is currently checked out and not yet returned.
 */
export function getPatternLastAction(patternId: string): "TAKE" | "RETURN" | null {
  const all = getAllTransactions();
  const forPattern = all
    .filter((t) => t.pattern_id === patternId)
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  if (forPattern.length === 0) return null;
  return forPattern[forPattern.length - 1].action;
}

/**
 * Returns true if this value has ever been recorded as an employee_id
 * in any transaction, OR matches the provided currentEmployeeId.
 * Used to block employee QR codes from being recorded as pattern IDs.
 */
export function isKnownEmployeeId(value: string, currentEmployeeId?: string | null): boolean {
  if (currentEmployeeId && value === currentEmployeeId) return true;
  const all = getAllTransactions();
  return all.some((t) => t.employee_id === value);
}

/**
 * Returns the employee_id who last TOOK a pattern (if it's currently out).
 */
export function getPatternTakenBy(patternId: string): string | null {
  const all = getAllTransactions();
  const forPattern = all
    .filter((t) => t.pattern_id === patternId)
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  if (forPattern.length === 0) return null;
  const last = forPattern[forPattern.length - 1];
  return last.action === "TAKE" ? last.employee_id : null;
}
