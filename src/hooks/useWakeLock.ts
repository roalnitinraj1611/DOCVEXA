import { useCallback, useEffect, useRef, useState } from 'react';

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

/**
 * Keeps the mobile screen awake while reading using the native Screen Wake Lock API.
 * Gracefully degrades when unsupported by the browser or iframe policy.
 */
export function useWakeLock() {
  const [supported] = useState<boolean>(() => {
    if (typeof navigator === 'undefined') return false;
    return Boolean((navigator as unknown as NavigatorWithWakeLock).wakeLock);
  });
  const [active, setActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const wantedRef = useRef(false);

  const acquire = useCallback(async () => {
    const nav = navigator as unknown as NavigatorWithWakeLock;
    if (!nav.wakeLock) return false;
    try {
      const sentinel = await nav.wakeLock.request('screen');
      sentinelRef.current = sentinel;
      setActive(true);
      sentinel.addEventListener?.('release', () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
          setActive(false);
        }
      });
      return true;
    } catch {
      setActive(false);
      return false;
    }
  }, []);

  const release = useCallback(async () => {
    wantedRef.current = false;
    const s = sentinelRef.current;
    sentinelRef.current = null;
    setActive(false);
    try {
      await s?.release();
    } catch {
      // noop
    }
  }, []);

  const toggle = useCallback(async (): Promise<'on' | 'off' | 'unsupported'> => {
    if (!supported) return 'unsupported';
    if (wantedRef.current && sentinelRef.current) {
      await release();
      return 'off';
    }
    wantedRef.current = true;
    const ok = await acquire();
    return ok ? 'on' : 'unsupported';
  }, [supported, acquire, release]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible' && wantedRef.current && !sentinelRef.current) {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      void release();
    };
  }, [acquire, release]);

  return { supported, active, toggle };
}
