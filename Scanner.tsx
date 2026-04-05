import { useState, useCallback, useRef } from "react";
import { QRScanner } from "../components/QRScanner";
import { PatternList } from "../components/PatternList";
import { HistoryViewer } from "../components/HistoryViewer";
import {
  playSuccessBeep,
  playDuplicateBeep,
  playEmployeeBeep,
  playSubmitBeep,
  vibrate,
} from "../lib/feedback";
import {
  saveTransactions,
  generateTransactionId,
  generateSessionId,
  getPatternLastAction,
  getPatternTakenBy,
} from "../lib/storage";
import { parseQRCode } from "../lib/qr";
import type { SessionState, ScannedPattern } from "../types/scanner";
import { UserCheck, QrCode, CheckCircle2, Lock } from "lucide-react";

const SCAN_COOLDOWN_MS = 800;

function initialState(): SessionState {
  return {
    session_id: "",
    employee_id: null,
    scannedPatterns: [],
    action: "TAKE",
    // Always start in employee mode — must scan employee first
    scanMode: "employee",
    active: false,
  };
}

export function ScannerPage() {
  const [session, setSession] = useState<SessionState>(initialState());
  const [duplicateId, setDuplicateId] = useState<string | null>(null);
  const [lastScanTime, setLastScanTime] = useState(0);
  const [submitMsg, setSubmitMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [scanFlash, setScanFlash] = useState(false);
  const [lastRawScan, setLastRawScan] = useState<string | null>(null);
  const [conflictAlert, setConflictAlert] = useState<{ patternId: string; takenBy: string | null } | null>(null);
  const [employeeInPatternAlert, setEmployeeInPatternAlert] = useState<string | null>(null);
  const [invalidQrAlert, setInvalidQrAlert] = useState<{ reason: "no_secret" | "wrong_type"; raw: string } | null>(null);
  const [notTakenAlert, setNotTakenAlert] = useState<string | null>(null);
  // Pending pattern — set after a successful scan, confirmed before adding to session
  const [pendingPattern, setPendingPattern] = useState<{ displayId: string; qty: number } | null>(null);
  const pendingRef = useRef<{ displayId: string; qty: number } | null>(null);
  const submitMsgTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const conflictTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const empPatternTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const invalidQrTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notTakenTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function startSession() {
    setSession({
      session_id: generateSessionId(),
      employee_id: null,
      scannedPatterns: [],
      action: "TAKE",
      scanMode: "employee", // Always start here — locked procedure
      active: true,
    });
    setDuplicateId(null);
    setSubmitMsg(null);
    vibrate(30);
  }

  function endSession() {
    setSession(initialState());
    setDuplicateId(null);
    setSubmitMsg(null);
    setConflictAlert(null);
    setEmployeeInPatternAlert(null);
    setInvalidQrAlert(null);
    setNotTakenAlert(null);
    setLastRawScan(null);
    setPendingPattern(null);
    pendingRef.current = null;
  }

  /** Keep state and ref in sync so handleScan (useCallback) can always read the latest pending */
  function setPending(p: { displayId: string; qty: number } | null) {
    pendingRef.current = p;
    setPendingPattern(p);
  }

  function clearAllAlerts() {
    setConflictAlert(null);
    setEmployeeInPatternAlert(null);
    setInvalidQrAlert(null);
    setNotTakenAlert(null);
    clearTimeout(conflictTimer.current ?? undefined);
    clearTimeout(empPatternTimer.current ?? undefined);
    clearTimeout(invalidQrTimer.current ?? undefined);
    clearTimeout(notTakenTimer.current ?? undefined);
  }

  function switchToEmployeeMode() {
    clearAllAlerts();
    setSession((s) => ({ ...s, scanMode: "employee" }));
  }

  function switchToPatternMode() {
    if (!session.employee_id) return;
    clearAllAlerts();
    setSession((s) => ({ ...s, scanMode: "pattern" }));
  }

  /** Show an invalid-QR alert and auto-dismiss after 5 s */
  function fireInvalidQr(reason: "no_secret" | "wrong_type", raw: string) {
    playDuplicateBeep();
    vibrate([80, 40, 80]);
    clearTimeout(invalidQrTimer.current ?? undefined);
    setInvalidQrAlert({ reason, raw });
    setConflictAlert(null);
    setEmployeeInPatternAlert(null);
    invalidQrTimer.current = setTimeout(() => setInvalidQrAlert(null), 5000);
  }

  const handleScan = useCallback((raw: string) => {
    const now = Date.now();
    if (now - lastScanTime < SCAN_COOLDOWN_MS) return;
    setLastScanTime(now);

    const parsed = parseQRCode(raw);

    // Always show the display ID (secret stripped) for the debug line
    setLastRawScan(parsed.displayId || raw);

    // ── Gate 1: Must contain the company secret ──
    if (!parsed.valid) {
      fireInvalidQr("no_secret", raw);
      return;
    }

    setSession((prev) => {
      if (!prev.active) return prev;

      // ── STEP 1: Employee mode ──
      if (prev.scanMode === "employee") {
        // Must be an EMP QR in employee mode
        if (parsed.type !== "employee") {
          // Pattern QR scanned in employee slot — fire alert outside setState
          setTimeout(() => fireInvalidQr("wrong_type", raw), 0);
          return prev;
        }
        if (prev.employee_id === parsed.displayId) return prev; // Same employee, ignore
        // Successful employee scan — clear any stale alerts
        clearAllAlerts();
        playEmployeeBeep();
        vibrate(60);
        setScanFlash(true);
        setTimeout(() => setScanFlash(false), 200);
        // Store display ID — secret is never persisted
        return { ...prev, employee_id: parsed.displayId, scanMode: "pattern" };
      }

      // ── STEP 2: Pattern mode — only reachable if employee_id is set ──
      if (!prev.employee_id) return prev; // Safety guard

      // Must be a PAT QR in pattern mode
      if (parsed.type !== "pattern") {
        // Employee QR (or other) scanned in pattern slot
        clearTimeout(empPatternTimer.current ?? undefined);
        setEmployeeInPatternAlert(parsed.displayId);
        setConflictAlert(null);
        setInvalidQrAlert(null);
        empPatternTimer.current = setTimeout(() => setEmployeeInPatternAlert(null), 5000);
        playDuplicateBeep();
        vibrate([80, 40, 80]);
        return prev;
      }

      const displayId = parsed.displayId;

      const alreadyScanned = prev.scannedPatterns.find((p) => p.value === displayId);
      if (alreadyScanned) {
        playDuplicateBeep();
        vibrate([50, 30, 50]);
        setDuplicateId(alreadyScanned.id);
        setTimeout(() => setDuplicateId(null), 2000);
        return prev;
      }

      const lastAction = getPatternLastAction(displayId);

      // ── RETURN block: pattern must be currently TAKEN to be returned ──
      if (prev.action === "RETURN") {
        if (lastAction !== "TAKE") {
          playDuplicateBeep();
          vibrate([100, 50, 100]);
          clearTimeout(notTakenTimer.current ?? undefined);
          setNotTakenAlert(displayId);
          setConflictAlert(null);
          setInvalidQrAlert(null);
          notTakenTimer.current = setTimeout(() => setNotTakenAlert(null), 5000);
          return prev;
        }
      }

      // ── TAKE conflict check: pattern must not already be out ──
      if (prev.action === "TAKE") {
        if (lastAction === "TAKE") {
          const takenBy = getPatternTakenBy(displayId);
          playDuplicateBeep();
          vibrate([100, 50, 100, 50, 100]);
          clearTimeout(conflictTimer.current ?? undefined);
          setConflictAlert({ patternId: displayId, takenBy });
          setInvalidQrAlert(null);
          conflictTimer.current = setTimeout(() => setConflictAlert(null), 5000);
          return prev;
        }
      }

      // Successful pattern scan — clear any stale alerts
      clearAllAlerts();

      // Auto-commit any existing pending pattern before setting a new one
      const existing = pendingRef.current;
      if (existing) {
        const now = new Date().toISOString();
        const copies: ScannedPattern[] = Array.from({ length: existing.qty }, () => ({
          id: `pat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          value: existing.displayId,
          timestamp: now,
        }));
        setSession((s) => ({ ...s, scannedPatterns: [...s.scannedPatterns, ...copies] }));
      }

      playSuccessBeep();
      vibrate(40);
      setScanFlash(true);
      setTimeout(() => setScanFlash(false), 200);

      // Set new pending — user adjusts qty before it's committed
      setPending({ displayId, qty: 1 });

      return prev; // session state unchanged here; pattern added via setPending/confirmPending
    });
  }, [lastScanTime]);

  function handleRemoveLast() {
    setSession((prev) => ({
      ...prev,
      scannedPatterns: prev.scannedPatterns.slice(0, -1),
    }));
    vibrate(20);
  }

  function handleRemove(id: string) {
    setSession((prev) => ({
      ...prev,
      scannedPatterns: prev.scannedPatterns.filter((p) => p.id !== id),
    }));
    vibrate(20);
  }

  /** Commit the pending pattern (with its current qty) to the session */
  function confirmPending() {
    if (!pendingPattern) return;
    const { displayId, qty } = pendingPattern;
    const now = new Date().toISOString();
    const copies: ScannedPattern[] = Array.from({ length: qty }, () => ({
      id: `pat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      value: displayId,
      timestamp: now,
    }));
    setSession((prev) => ({ ...prev, scannedPatterns: [...prev.scannedPatterns, ...copies] }));
    playSubmitBeep();
    vibrate([30, 20, 60]);
    setPending(null);
  }

  /** Discard the pending pattern without adding it */
  function discardPending() {
    setPending(null);
    vibrate(20);
  }

  function handleSubmit() {
    if (!session.employee_id) {
      setSubmitMsg({ type: "error", text: "Scan an employee ID first." });
      vibrate([100, 50, 100]);
      clearTimeout(submitMsgTimer.current ?? undefined);
      submitMsgTimer.current = setTimeout(() => setSubmitMsg(null), 3000);
      return;
    }

    // Auto-commit any pending pattern before submitting
    const pending = pendingRef.current;
    let extraPatterns: ScannedPattern[] = [];
    if (pending) {
      const now2 = new Date().toISOString();
      extraPatterns = Array.from({ length: pending.qty }, () => ({
        id: `pat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        value: pending.displayId,
        timestamp: now2,
      }));
      setPending(null);
    }

    const allPatterns = [...session.scannedPatterns, ...extraPatterns];

    if (allPatterns.length === 0) {
      setSubmitMsg({ type: "error", text: "Scan at least one pattern before submitting." });
      vibrate([100, 50, 100]);
      clearTimeout(submitMsgTimer.current ?? undefined);
      submitMsgTimer.current = setTimeout(() => setSubmitMsg(null), 3000);
      return;
    }

    const now = new Date().toISOString();
    const transactions = allPatterns.map((p) => ({
      transaction_id: generateTransactionId(),
      session_id: session.session_id,
      timestamp: now,
      employee_id: session.employee_id!,
      pattern_id: p.value,
      action: session.action,
    }));

    saveTransactions(transactions);
    playSubmitBeep();
    vibrate([50, 30, 50, 30, 100]);

    const count = transactions.length;
    const empId = session.employee_id;
    const action = session.action;

    endSession();
    setSubmitMsg({
      type: "success",
      text: `Submitted ${count} pattern${count > 1 ? "s" : ""} for ${empId} (${action}).`,
    });
    clearTimeout(submitMsgTimer.current ?? undefined);
    submitMsgTimer.current = setTimeout(() => setSubmitMsg(null), 5000);
  }

  const employeeDone = !!session.employee_id;
  const canSubmit = session.active && employeeDone && (session.scannedPatterns.length > 0 || !!pendingPattern);

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b border-border px-4 py-3 flex items-center justify-between">
        <div>
          <h1 className="text-base font-bold text-foreground leading-tight">QR Pattern Tracker</h1>
          <p className="text-xs text-muted-foreground">Garment Factory</p>
        </div>
        {session.active && (
          <button
            onClick={endSession}
            className="text-xs text-muted-foreground hover:text-destructive transition-colors border border-border rounded-lg px-2.5 py-1.5"
          >
            Cancel
          </button>
        )}
      </header>

      <main className="flex-1 px-4 py-4 space-y-4 max-w-lg mx-auto w-full pb-6">
        {/* Submit Message */}
        {submitMsg && (
          <div
            className={[
              "rounded-xl px-3 py-2.5 text-sm font-medium slide-up",
              submitMsg.type === "success"
                ? "bg-green-50 border border-green-200 text-green-700"
                : "bg-red-50 border border-red-200 text-red-700",
            ].join(" ")}
          >
            {submitMsg.text}
          </div>
        )}

        {!session.active ? (
          /* ── START SESSION ── */
          <div className="space-y-4">
            <div className="rounded-2xl border-2 border-dashed border-primary/30 bg-primary/5 px-6 py-10 text-center space-y-5">
              <div className="text-4xl">📱</div>
              <div>
                <h2 className="text-lg font-bold text-foreground">Ready to scan</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  You will scan your employee ID first, then scan patterns.
                </p>
              </div>

              {/* Step preview */}
              <div className="flex items-center gap-2 justify-center text-xs text-muted-foreground">
                <div className="flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground font-bold flex items-center justify-center text-[10px]">1</span>
                  <span>Scan Employee</span>
                </div>
                <div className="h-px w-6 bg-border" />
                <div className="flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-muted text-muted-foreground font-bold flex items-center justify-center text-[10px]">2</span>
                  <span>Scan Patterns</span>
                </div>
                <div className="h-px w-6 bg-border" />
                <div className="flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-muted text-muted-foreground font-bold flex items-center justify-center text-[10px]">3</span>
                  <span>Submit</span>
                </div>
              </div>

              <button
                onClick={startSession}
                className="w-full bg-primary text-primary-foreground font-semibold rounded-xl py-3.5 text-base hover:opacity-90 active:scale-[0.98] transition-all"
              >
                Start Session
              </button>
            </div>

            <div className="border-t border-border pt-4">
              <HistoryViewer />
            </div>
          </div>
        ) : (
          /* ── ACTIVE SESSION ── */
          <div className="space-y-4">
            {/* Step Indicator */}
            <div className="flex rounded-xl overflow-hidden border border-border">
              {/* Step 1 */}
              <button
                onClick={switchToEmployeeMode}
                className={[
                  "flex-1 flex items-center justify-center gap-1.5 py-3 text-xs font-bold transition-all border-r border-border",
                  session.scanMode === "employee"
                    ? "bg-purple-600 text-white"
                    : employeeDone
                    ? "bg-green-50 text-green-700"
                    : "bg-secondary text-muted-foreground",
                ].join(" ")}
              >
                {employeeDone && session.scanMode !== "employee" ? (
                  <CheckCircle2 size={13} />
                ) : (
                  <UserCheck size={13} />
                )}
                STEP 1: EMPLOYEE
              </button>

              {/* Step 2 */}
              <button
                onClick={switchToPatternMode}
                disabled={!employeeDone}
                className={[
                  "flex-1 flex items-center justify-center gap-1.5 py-3 text-xs font-bold transition-all",
                  !employeeDone
                    ? "bg-muted text-muted-foreground cursor-not-allowed opacity-60"
                    : session.scanMode === "pattern"
                    ? "bg-blue-600 text-white"
                    : "bg-secondary text-muted-foreground",
                ].join(" ")}
              >
                {!employeeDone ? <Lock size={12} /> : <QrCode size={13} />}
                STEP 2: PATTERNS
              </button>
            </div>

            {/* Instruction Banner */}
            {!employeeDone ? (
              <div className="rounded-xl bg-purple-50 border border-purple-200 px-3 py-2.5 text-sm text-purple-800 font-medium text-center">
                Point camera at your <strong>Employee ID</strong> QR code to begin
              </div>
            ) : session.scanMode === "employee" ? (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-sm text-amber-800 font-medium text-center">
                Scan a new employee ID to switch employee, or tap <strong>Step 2</strong> to scan patterns
              </div>
            ) : (
              <div className="rounded-xl bg-blue-50 border border-blue-200 px-3 py-2.5 text-sm text-blue-800 font-medium text-center">
                Scanning patterns for <span className="font-mono font-bold">{session.employee_id}</span>
              </div>
            )}

            {/* NOT TAKEN ALERT — trying to RETURN a pattern that was never taken */}
            {notTakenAlert && !conflictAlert && !employeeInPatternAlert && !invalidQrAlert && (
              <div className="rounded-xl bg-red-50 border-2 border-red-500 px-3 py-3 slide-up space-y-1.5">
                <div className="flex items-center gap-2 text-red-700 font-bold text-sm">
                  <span>🚫</span>
                  <span>CANNOT RETURN — NOT TAKEN</span>
                </div>
                <p className="text-xs text-red-700 leading-relaxed">
                  <span className="font-mono font-bold bg-red-100 px-1 rounded">{notTakenAlert}</span>
                  {" "}has <strong>no active checkout</strong> — it was never taken or has already been returned.
                </p>
                <p className="text-xs text-red-600">Only patterns that are currently checked out can be returned.</p>
              </div>
            )}

            {/* CONFLICT ALERT — pattern already checked out and not returned */}
            {conflictAlert && !employeeInPatternAlert && (
              <div className="rounded-xl bg-red-50 border-2 border-red-500 px-3 py-3 slide-up space-y-1.5">
                <div className="flex items-center gap-2 text-red-700 font-bold text-sm">
                  <span>⛔</span>
                  <span>PATTERN NOT YET RETURNED</span>
                </div>
                <p className="text-xs text-red-700 leading-relaxed">
                  <span className="font-mono font-bold bg-red-100 px-1 rounded">{conflictAlert.patternId}</span>
                  {" "}has been taken and <strong>not returned yet</strong>.
                  {conflictAlert.takenBy ? (
                    <> Last taken by employee{" "}
                      <span className="font-mono font-bold">{conflictAlert.takenBy}</span>.
                    </>
                  ) : null}
                </p>
                <p className="text-xs text-red-600">
                  This pattern must be <strong>RETURNED</strong> before it can be taken again.
                </p>
              </div>
            )}

            {/* EMPLOYEE-IN-PATTERN ALERT — employee ID scanned in pattern mode */}
            {employeeInPatternAlert && !invalidQrAlert && (
              <div className="rounded-xl bg-orange-50 border-2 border-orange-400 px-3 py-3 slide-up space-y-1.5">
                <div className="flex items-center gap-2 text-orange-700 font-bold text-sm">
                  <span>🪪</span>
                  <span>EMPLOYEE ID SCANNED — NOT A PATTERN</span>
                </div>
                <p className="text-xs text-orange-700 leading-relaxed">
                  <span className="font-mono font-bold bg-orange-100 px-1 rounded">{employeeInPatternAlert}</span>
                  {" "}is an <strong>Employee ID</strong>, not a pattern QR code.
                  It cannot be recorded as a pattern.
                </p>
                <p className="text-xs text-orange-600">Make sure you are scanning the correct QR code.</p>
              </div>
            )}

            {/* INVALID QR ALERT — no company secret or wrong field type */}
            {invalidQrAlert && (
              <div className="rounded-xl bg-yellow-50 border-2 border-yellow-500 px-3 py-3 slide-up space-y-1.5">
                {invalidQrAlert.reason === "no_secret" ? (
                  <>
                    <div className="flex items-center gap-2 text-yellow-800 font-bold text-sm">
                      <span>⚠️</span>
                      <span>UNRECOGNISED QR CODE</span>
                    </div>
                    <p className="text-xs text-yellow-800 leading-relaxed">
                      This QR code is <strong>not a company-issued code</strong>.
                      Only official QR codes from this factory are accepted.
                    </p>
                    <p className="text-xs text-yellow-700">Check that you are scanning the correct QR code.</p>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-2 text-yellow-800 font-bold text-sm">
                      <span>⚠️</span>
                      <span>WRONG QR TYPE</span>
                    </div>
                    <p className="text-xs text-yellow-800 leading-relaxed">
                      {session.scanMode === "employee"
                        ? "A Pattern QR code was scanned in the Employee ID field."
                        : "This QR code does not match the expected field type."}
                    </p>
                    <p className="text-xs text-yellow-700">
                      {session.scanMode === "employee"
                        ? "Please scan your Employee ID card (starts with EMP)."
                        : "Please scan a Pattern card (starts with PAT)."}
                    </p>
                  </>
                )}
              </div>
            )}

            {/* TAKE / RETURN Toggle — only shown in pattern mode */}
            {employeeDone && session.scanMode === "pattern" && (
              <div className="flex rounded-xl overflow-hidden border border-border p-1 gap-1 bg-secondary">
                <button
                  onClick={() => { clearAllAlerts(); setSession((s) => ({ ...s, action: "TAKE" })); }}
                  className={[
                    "flex-1 py-2.5 rounded-lg text-sm font-bold transition-all",
                    session.action === "TAKE"
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  ].join(" ")}
                >
                  TAKE
                </button>
                <button
                  onClick={() => { clearAllAlerts(); setSession((s) => ({ ...s, action: "RETURN" })); }}
                  className={[
                    "flex-1 py-2.5 rounded-lg text-sm font-bold transition-all",
                    session.action === "RETURN"
                      ? "bg-warning text-warning-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  ].join(" ")}
                >
                  RETURN
                </button>
              </div>
            )}

            {/* Camera */}
            <div className={scanFlash ? "scan-flash" : ""}>
              <QRScanner
                onScan={handleScan}
                active={session.active}
                lastScanned={lastRawScan}
              />
            </div>

            {/* Pending Pattern Confirmation — appears after every successful scan */}
            {pendingPattern && (
              <div className="rounded-xl border-2 border-blue-400 bg-blue-50 p-3 space-y-3 slide-up">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">Pattern scanned — confirm quantity</p>
                  <button
                    onClick={discardPending}
                    className="text-xs text-blue-400 hover:text-blue-700 transition-colors"
                  >✕ discard</button>
                </div>

                <p className="font-mono text-sm font-bold text-blue-900 bg-blue-100 px-2 py-1 rounded-lg break-all">
                  {pendingPattern.displayId}
                </p>

                <div className="flex items-center gap-3">
                  <span className="text-xs text-blue-700 font-medium shrink-0">How many?</span>
                  {/* Quantity spinner */}
                  <div className="flex items-center border border-blue-300 rounded-lg overflow-hidden bg-white">
                    <button
                      onClick={() => setPending({ ...pendingPattern, qty: Math.max(1, pendingPattern.qty - 1) })}
                      className="px-3 py-2 text-lg font-bold text-blue-600 hover:bg-blue-50 transition-colors select-none active:bg-blue-100"
                    >−</button>
                    <span className="px-4 text-lg font-bold text-blue-900 min-w-[3rem] text-center">
                      {pendingPattern.qty}
                    </span>
                    <button
                      onClick={() => setPending({ ...pendingPattern, qty: Math.min(99, pendingPattern.qty + 1) })}
                      className="px-3 py-2 text-lg font-bold text-blue-600 hover:bg-blue-50 transition-colors select-none active:bg-blue-100"
                    >+</button>
                  </div>
                  <button
                    onClick={confirmPending}
                    className="flex-1 bg-blue-600 text-white text-sm font-bold rounded-lg py-2.5 hover:bg-blue-700 active:scale-[0.97] transition-all"
                  >
                    ✓ Add {pendingPattern.qty === 1 ? "1 piece" : `${pendingPattern.qty} pieces`}
                  </button>
                </div>
              </div>
            )}

            {/* Employee ID Card */}
            <div
              className={[
                "rounded-xl border p-3 flex items-center justify-between transition-all",
                employeeDone
                  ? "border-green-200 bg-green-50"
                  : "border-border bg-card",
              ].join(" ")}
            >
              <span className="text-xs font-medium flex items-center gap-1.5">
                {employeeDone ? (
                  <CheckCircle2 size={14} className="text-green-600" />
                ) : (
                  <UserCheck size={14} className="text-muted-foreground" />
                )}
                <span className={employeeDone ? "text-green-800" : "text-muted-foreground"}>
                  Employee ID
                </span>
              </span>
              {session.employee_id ? (
                <span className="font-mono text-sm font-bold text-green-700 bg-green-100 px-2 py-0.5 rounded-lg">
                  {session.employee_id}
                </span>
              ) : (
                <span className="text-xs text-muted-foreground italic">Waiting for scan...</span>
              )}
            </div>

            {/* Pattern List — only shown in pattern step */}
            {employeeDone && (
              <div className="rounded-xl border border-border bg-card p-3 space-y-2">
                <PatternList
                  patterns={session.scannedPatterns}
                  onRemoveLast={handleRemoveLast}
                  onRemove={handleRemove}
                  duplicateId={duplicateId}
                  action={session.action}
                />
              </div>
            )}

            {/* Submit */}
            {employeeDone && (
              <button
                onClick={handleSubmit}
                disabled={!canSubmit}
                className={[
                  "w-full rounded-xl py-4 text-base font-bold transition-all",
                  canSubmit
                    ? "bg-green-600 text-white hover:bg-green-700 active:scale-[0.98] shadow-sm"
                    : "bg-muted text-muted-foreground cursor-not-allowed",
                ].join(" ")}
              >
                {canSubmit
                  ? (() => {
                      const total = session.scannedPatterns.length + (pendingPattern ? pendingPattern.qty : 0);
                      return `Submit ${total} pattern${total > 1 ? "s" : ""} (${session.action})`;
                    })()
                  : "Scan at least one pattern to submit"}
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
