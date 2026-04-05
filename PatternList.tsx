import { Trash2, X } from "lucide-react";
import type { ScannedPattern } from "../types/scanner";

interface PatternListProps {
  patterns: ScannedPattern[];
  onRemoveLast: () => void;
  onRemove: (id: string) => void;
  duplicateId: string | null;
  action: "TAKE" | "RETURN";
}

export function PatternList({ patterns, onRemoveLast, onRemove, duplicateId, action }: PatternListProps) {
  if (patterns.length === 0) {
    return (
      <div className="rounded-xl border-2 border-dashed border-border p-6 text-center text-muted-foreground text-sm">
        No patterns scanned yet.<br />
        <span className="text-xs">Start scanning to add patterns.</span>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-foreground">
          Patterns{" "}
          <span
            className="inline-flex items-center justify-center rounded-full px-2 py-0.5 text-xs font-bold"
            style={{
              background: action === "TAKE" ? "hsl(220 85% 50%)" : "hsl(38 95% 50%)",
              color: "white",
            }}
          >
            {patterns.length}
          </span>
        </span>
        {patterns.length > 0 && (
          <button
            onClick={onRemoveLast}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors"
          >
            <Trash2 size={12} />
            Remove last
          </button>
        )}
      </div>
      <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
        {[...patterns].reverse().map((p, idx) => {
          const isDuplicate = p.id === duplicateId;
          const isFirst = idx === 0;
          return (
            <div
              key={p.id}
              className={[
                "flex items-center justify-between rounded-lg px-3 py-2.5 text-sm transition-all",
                "slide-up",
                isDuplicate ? "shake bg-red-50 border border-red-300 text-red-700" : "",
                isFirst && !isDuplicate
                  ? "bg-accent border border-accent-foreground/20 text-accent-foreground font-medium"
                  : "",
                !isDuplicate && !isFirst ? "bg-secondary text-secondary-foreground" : "",
              ].join(" ")}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex-shrink-0 inline-flex items-center justify-center w-5 h-5 rounded-full bg-primary/10 text-primary text-xs font-bold">
                  {patterns.length - idx}
                </span>
                <span className="truncate font-mono text-xs">{p.value}</span>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                {isDuplicate && (
                  <span className="text-xs text-red-600 font-semibold">DUPLICATE</span>
                )}
                <button
                  onClick={() => onRemove(p.id)}
                  className="text-muted-foreground hover:text-destructive transition-colors ml-1"
                  aria-label="Remove"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
