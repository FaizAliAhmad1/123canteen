const SOUND_PREF_PREFIX = "campusbite_canteen_sound_";
const CHIME_COOLDOWN_MS = 2500;

let sharedAudioCtx: AudioContext | null = null;
let lastChimeAtMs = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

export function loadCanteenSoundPreference(staffId: string): boolean {
  if (typeof window === "undefined" || !staffId) return false;
  try {
    return window.localStorage.getItem(`${SOUND_PREF_PREFIX}${staffId}`) === "true";
  } catch {
    return false;
  }
}

export function saveCanteenSoundPreference(
  staffId: string,
  enabled: boolean
): void {
  if (typeof window === "undefined" || !staffId) return;
  try {
    window.localStorage.setItem(
      `${SOUND_PREF_PREFIX}${staffId}`,
      enabled ? "true" : "false"
    );
  } catch {
    // Ignore storage errors
  }
}

/**
 * Unlocks Web Audio cleanly inside a user click gesture so future incoming order chimes are allowed.
 */
export async function unlockNotificationAudio(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    return ctx.state === "running";
  } catch {
    return false;
  }
}

/**
 * Plays a crisp, brief two-tone new-order bell chime if audio is unlocked and outside the cooldown window.
 */
export function playNewOrderChime(): boolean {
  const nowMs = Date.now();
  if (nowMs - lastChimeAtMs < CHIME_COOLDOWN_MS) {
    return false;
  }

  const ctx = getAudioContext();
  if (!ctx || ctx.state !== "running") {
    return false;
  }

  try {
    lastChimeAtMs = nowMs;
    const t0 = ctx.currentTime;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
    gain.connect(ctx.destination);

    const osc1 = ctx.createOscillator();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(880, t0);
    osc1.frequency.setValueAtTime(1174.66, t0 + 0.12);
    osc1.connect(gain);

    osc1.start(t0);
    osc1.stop(t0 + 0.36);
    return true;
  } catch {
    return false;
  }
}
