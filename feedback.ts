let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (!audioCtx) {
    try {
      audioCtx = new AudioContext();
    } catch {
      return null;
    }
  }
  return audioCtx;
}

export function playBeep(frequency = 880, duration = 100, type: OscillatorType = "sine"): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.frequency.value = frequency;
    oscillator.type = type;

    gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration / 1000);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + duration / 1000);
  } catch {
    // Silently fail if audio not available
  }
}

export function playSuccessBeep(): void {
  playBeep(880, 80, "sine");
}

export function playDuplicateBeep(): void {
  playBeep(300, 200, "square");
}

export function playEmployeeBeep(): void {
  playBeep(660, 100, "sine");
  setTimeout(() => playBeep(880, 100, "sine"), 120);
}

export function playSubmitBeep(): void {
  playBeep(660, 80, "sine");
  setTimeout(() => playBeep(880, 80, "sine"), 100);
  setTimeout(() => playBeep(1100, 120, "sine"), 200);
}

export function vibrate(pattern: number | number[] = 50): void {
  if ("vibrate" in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Silently fail
    }
  }
}
