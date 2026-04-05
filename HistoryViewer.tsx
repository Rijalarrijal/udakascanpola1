import { useState } from "react";
import { History, Trash2, ChevronDown, ChevronUp, Download, TableProperties } from "lucide-react";
import { getAllTransactions, clearAllTransactions } from "../lib/storage";
import type { Transaction } from "../types/scanner";
import * as XLSX from "xlsx";

interface GroupedRow {
  groupKey: string;
  timestamp: string;
  employee_id: string;
  pattern_id: string;
  action: "TAKE" | "RETURN";
  session_id: string;
  qty: number;
  transaction_ids: string[];
}

function groupTransactions(transactions: Transaction[]): GroupedRow[] {
  const map = new Map<string, GroupedRow>();
  for (const t of transactions) {
    const key = `${t.session_id}||${t.employee_id}||${t.pattern_id}||${t.action}`;
    if (map.has(key)) {
      const row = map.get(key)!;
      row.qty += 1;
      row.transaction_ids.push(t.transaction_id);
    } else {
      map.set(key, {
        groupKey: key,
        timestamp: t.timestamp,
        employee_id: t.employee_id,
        pattern_id: t.pattern_id,
        action: t.action as "TAKE" | "RETURN",
        session_id: t.session_id,
        qty: 1,
        transaction_ids: [t.transaction_id],
      });
    }
  }
  return Array.from(map.values());
}

function formatTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    const date = d.toLocaleDateString("en-GB");
    const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    return `${date} ${time}`;
  } catch {
    return iso;
  }
}

function downloadXLSX(rows: GroupedRow[]) {
  const headers = ["#", "Timestamp", "Employee ID", "Pattern ID", "Action", "QTY", "Session ID"];
  const data = rows.map((r, i) => [
    i + 1,
    formatTimestamp(r.timestamp),
    r.employee_id,
    r.pattern_id,
    r.action,
    r.qty,
    r.session_id,
  ]);

  const ws = XLSX.utils.aoa_to_sheet([headers, ...data]);

  // Column widths
  ws["!cols"] = [
    { wch: 5 },   // #
    { wch: 20 },  // Timestamp
    { wch: 18 },  // Employee ID
    { wch: 24 },  // Pattern ID
    { wch: 10 },  // Action
    { wch: 6 },   // QTY
    { wch: 28 },  // Session ID
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Transactions");
  const dateStr = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `qr_pattern_transactions_${dateStr}.xlsx`);
}

export function HistoryViewer() {
  const [open, setOpen] = useState(false);
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  function handleOpen() {
    setTransactions(getAllTransactions());
    setOpen(true);
  }

  function handleRefresh() {
    setTransactions(getAllTransactions());
  }

  function handleClear() {
    if (window.confirm("Clear ALL transaction history? This cannot be undone.")) {
      clearAllTransactions();
      setTransactions([]);
    }
  }

  const grouped = groupTransactions(transactions);
  const totalQty = grouped.reduce((sum, r) => sum + r.qty, 0);

  if (!open) {
    return (
      <button
        onClick={handleOpen}
        className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <TableProperties size={14} />
        View transaction history
        <ChevronDown size={14} />
      </button>
    );
  }

  return (
    <div className="space-y-3">
      {/* Header row */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <button
          onClick={() => setOpen(false)}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <History size={14} />
          <span className="font-medium">Transaction History</span>
          <span className="text-xs bg-secondary text-secondary-foreground rounded-full px-2 py-0.5">
            {grouped.length} row{grouped.length !== 1 ? "s" : ""}
          </span>
          <ChevronUp size={14} />
        </button>

        <div className="flex items-center gap-2">
          {grouped.length > 0 && (
            <>
              <button
                onClick={() => downloadXLSX(grouped)}
                className="flex items-center gap-1.5 text-xs font-semibold text-white bg-green-600 hover:bg-green-700 active:scale-95 transition-all rounded-lg px-3 py-1.5"
              >
                <Download size={12} />
                Download XLSX
              </button>
              <button
                onClick={handleClear}
                className="flex items-center gap-1 text-xs text-red-500 hover:text-red-700 border border-red-200 hover:border-red-400 rounded-lg px-2.5 py-1.5 transition-all"
              >
                <Trash2 size={12} />
                Clear
              </button>
            </>
          )}
        </div>
      </div>

      {grouped.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-8 text-center">
          <p className="text-sm text-muted-foreground">No transactions recorded yet.</p>
          <p className="text-xs text-muted-foreground mt-1">Complete a scan session to see records here.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-border overflow-hidden">
          <div className="overflow-x-auto overflow-y-auto max-h-80">
            <table className="text-xs w-full border-collapse">
              <thead>
                <tr className="bg-secondary sticky top-0 z-10">
                  <th className="text-center px-3 py-2.5 font-bold text-secondary-foreground border-b border-border min-w-[36px]">#</th>
                  <th className="text-left px-3 py-2.5 font-bold text-secondary-foreground border-b border-border whitespace-nowrap min-w-[140px]">Timestamp</th>
                  <th className="text-left px-3 py-2.5 font-bold text-secondary-foreground border-b border-border whitespace-nowrap min-w-[110px]">Employee ID</th>
                  <th className="text-left px-3 py-2.5 font-bold text-secondary-foreground border-b border-border whitespace-nowrap min-w-[120px]">Pattern ID</th>
                  <th className="text-left px-3 py-2.5 font-bold text-secondary-foreground border-b border-border whitespace-nowrap min-w-[80px]">Action</th>
                  <th className="text-center px-3 py-2.5 font-bold text-secondary-foreground border-b border-border whitespace-nowrap min-w-[56px]">QTY</th>
                  <th className="text-left px-3 py-2.5 font-bold text-secondary-foreground border-b border-border whitespace-nowrap min-w-[160px]">Session ID</th>
                </tr>
              </thead>
              <tbody>
                {grouped.map((row, i) => (
                  <tr
                    key={row.groupKey}
                    className={[
                      "border-b border-border last:border-0 transition-colors",
                      i % 2 === 0 ? "bg-background" : "bg-secondary/40",
                      "hover:bg-accent/50",
                    ].join(" ")}
                  >
                    <td className="px-3 py-2 text-muted-foreground text-center font-mono">{i + 1}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-foreground font-mono">
                      {formatTimestamp(row.timestamp)}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap font-mono font-semibold text-foreground">
                      {row.employee_id}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap font-mono font-semibold text-foreground">
                      {row.pattern_id}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className={[
                        "rounded-full px-2 py-0.5 font-bold text-[11px]",
                        row.action === "TAKE"
                          ? "bg-blue-100 text-blue-700"
                          : "bg-orange-100 text-orange-700",
                      ].join(" ")}>
                        {row.action}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span className={[
                        "inline-block rounded-lg px-2 py-0.5 font-bold text-xs min-w-[1.5rem] text-center",
                        row.qty > 1
                          ? "bg-primary/10 text-primary"
                          : "text-muted-foreground",
                      ].join(" ")}>
                        {row.qty}
                      </span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap font-mono text-muted-foreground">
                      {row.session_id}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer summary */}
          <div className="bg-secondary/60 border-t border-border px-3 py-2 flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {grouped.length} row{grouped.length !== 1 ? "s" : ""}
              {" · "}
              {totalQty} piece{totalQty !== 1 ? "s" : ""} total
              {" · "}
              {transactions.length} raw transaction{transactions.length !== 1 ? "s" : ""}
            </span>
            <button onClick={handleRefresh} className="hover:text-foreground transition-colors">
              Refresh
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
