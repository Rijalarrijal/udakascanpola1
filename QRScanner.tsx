import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { ExternalLink, AlertTriangle } from "lucide-react";

interface QRScannerProps {
  onScan: (value: string) => void;
  active: boolean;
  lastScanned?: string | null;
}

function isInsideIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true; // Cross-origin check throws if in iframe
  }
}

export function QRScanner({ onScan, active, lastScanned }: QRScannerProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const mountedRef = useRef(false);
  const containerId = "qr-scanner-container";
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [inIframe] = useState(() => isInsideIframe());

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    async function startScanner() {
      if (!active || starting) return;
      setStarting(true);
      setError(null);

      try {
        const scanner = new Html5Qrcode(containerId);
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: "environment" },
          {
            fps: 15,
            qrbox: { width: 240, height: 240 },
            aspectRatio: 1.0,
            disableFlip: false,
          },
          (decodedText) => {
            if (mountedRef.current) {
              onScan(decodedText.trim());
            }
          },
          () => {
            // Per-frame failures are normal — ignore
          }
        );
      } catch (err) {
        if (!mountedRef.current) return;
        const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();

        if (msg.includes("permission") || msg.includes("notallowed") || msg.includes("denied")) {
          setError(
            inIframe
              ? "Camera blocked: this app is inside an embedded preview. Open it in a full browser tab to allow camera access."
              : "Camera permission denied. Tap the camera icon in your browser's address bar and allow access, then refresh."
          );
        } else if (msg.includes("notfound") || msg.includes("no camera") || msg.includes("no device")) {
          setError("No camera detected on this device. Use a smartphone or tablet with a rear camera.");
        } else if (msg.includes("https") || msg.includes("secure")) {
          setError("Camera requires HTTPS. Open the app using its published URL (https://...).");
        } else {
          setError(`Camera could not start: ${err instanceof Error ? err.message : String(err)}`);
        }
      } finally {
        if (mountedRef.current) setStarting(false);
      }
    }

    async function stopScanner() {
      if (scannerRef.current) {
        try {
          const state = scannerRef.current.getState();
          if (state === 2) await scannerRef.current.stop();
          scannerRef.current.clear();
        } catch { /* ignore */ }
        scannerRef.current = null;
      }
    }

    if (active) {
      startScanner();
    } else {
      stopScanner();
    }

    return () => { stopScanner(); };
  }, [active]);

  const appUrl = window.location.origin + window.location.pathname;

  return (
    <div className="space-y-2 w-full">
      {/* Iframe warning — shown before trying to start camera */}
      {inIframe && active && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-2">
          <div className="flex items-start gap-2">
            <AlertTriangle size={16} className="text-amber-600 flex-shrink-0 mt-0.5" />
            <div className="text-xs text-amber-800">
              <p className="font-bold mb-1">Camera blocked in preview</p>
              <p>This app is running inside an embedded preview window. Browsers block camera access in iframes.</p>
            </div>
          </div>
          <a
            href={appUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 w-full rounded-lg bg-amber-600 text-white text-xs font-bold py-2.5 hover:bg-amber-700 transition-colors"
          >
            <ExternalLink size={13} />
            Open in full browser tab (required for camera)
          </a>
        </div>
      )}

      {/* Camera viewport */}
      <div className="relative w-full">
        <div
          id={containerId}
          className="w-full overflow-hidden rounded-xl bg-black"
          style={{ minHeight: active ? 280 : 0 }}
        />
        {starting && (
          <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/80">
            <div className="text-white text-sm animate-pulse">Starting camera...</div>
          </div>
        )}
        {active && !starting && !error && (
          <div className="absolute inset-x-0 bottom-0 flex justify-center pb-3 pointer-events-none">
            <div className="bg-black/60 text-white text-xs rounded-full px-3 py-1">
              Point camera at QR code
            </div>
          </div>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700 space-y-1">
          <p className="font-semibold">Camera error</p>
          <p className="text-xs">{error}</p>
          {inIframe && (
            <a
              href={appUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 flex items-center justify-center gap-2 w-full rounded-lg bg-red-600 text-white text-xs font-bold py-2 hover:bg-red-700 transition-colors"
            >
              <ExternalLink size={12} />
              Open app in new tab
            </a>
          )}
        </div>
      )}

      {/* Last scanned debug line */}
      {lastScanned && (
        <div className="rounded-lg bg-green-50 border border-green-200 px-3 py-2 text-xs text-green-800">
          <span className="font-semibold">Last read: </span>
          <span className="font-mono">{lastScanned}</span>
        </div>
      )}
    </div>
  );
}
