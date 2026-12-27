export interface TtsState {
  supported: boolean;
  speaking: boolean;
  paused: boolean;
  rate: number;
}

export function isTtsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function stopSpeaking(): void {
  if (!isTtsSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // noop
  }
}

export function speakText(
  text: string,
  options: {
    rate?: number;
    onEnd?: () => void;
    onError?: () => void;
  } = {}
): boolean {
  if (!isTtsSupported()) return false;
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return false;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.rate = Math.max(0.6, Math.min(2.0, options.rate ?? 1));
    utterance.onend = () => options.onEnd?.();
    utterance.onerror = () => options.onError?.();
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    options.onError?.();
    return false;
  }
}

export function pauseSpeaking(): void {
  if (!isTtsSupported()) return;
  try {
    window.speechSynthesis.pause();
  } catch {
    // noop
  }
}

export function resumeSpeaking(): void {
  if (!isTtsSupported()) return;
  try {
    window.speechSynthesis.resume();
  } catch {
    // noop
  }
}
