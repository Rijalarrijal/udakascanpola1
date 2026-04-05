export type ScanMode = "pattern" | "employee";
export type ActionType = "TAKE" | "RETURN";

export interface ScannedPattern {
  id: string;
  value: string;
  timestamp: string;
}

export interface Transaction {
  transaction_id: string;
  session_id: string;
  timestamp: string;
  employee_id: string;
  pattern_id: string;
  action: ActionType;
}

export interface SessionState {
  session_id: string;
  employee_id: string | null;
  scannedPatterns: ScannedPattern[];
  action: ActionType;
  scanMode: ScanMode;
  active: boolean;
}
