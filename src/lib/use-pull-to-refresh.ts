import { useEffect, useRef, useState, type RefObject } from 'react';

export const PULL_THRESHOLD = 72;
export const PULL_MAX = 110;

/** Quanto o indicador desce: resistência crescente, como no Android/iOS. */
export function pullDistance(delta: number): number {
  if (delta <= 0) return 0;
  return Math.min(PULL_MAX, Math.round(delta * 0.5));
}

export function shouldRefresh(distance: number): boolean {
  return distance >= PULL_THRESHOLD * 0.5;
}

/**
 * Puxar para atualizar numa lista que rola. Só age quando a lista está no topo e o
 * dedo desce; em tela de toque. `onRefresh` precisa devolver uma promessa.
 */
export function usePullToRefresh(ref: RefObject<HTMLElement | null>, onRefresh: () => Promise<unknown>, onRelease?: () => void) {
  const [distance, setDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;
  const releaseRef = useRef(onRelease);
  releaseRef.current = onRelease;

  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia('(pointer: coarse)').matches) return;
    let startY: number | null = null;
    let current = 0;
    let busy = false;

    const onStart = (event: TouchEvent) => {
      if (busy || el.scrollTop > 0 || event.touches.length !== 1) { startY = null; return; }
      startY = event.touches[0].clientY;
    };
    const onMove = (event: TouchEvent) => {
      if (startY === null) return;
      const delta = event.touches[0].clientY - startY;
      if (delta <= 0 || el.scrollTop > 0) { current = 0; setDistance(0); return; }
      current = pullDistance(delta);
      setDistance(current);
    };
    const onEnd = async () => {
      if (startY === null) return;
      startY = null;
      const done = current; current = 0;
      if (!shouldRefresh(done) || busy) { setDistance(0); return; }
      busy = true; setRefreshing(true); setDistance(Math.round(PULL_THRESHOLD * 0.5));
      releaseRef.current?.();
      try { await refreshRef.current(); } catch { /* a lista mostra o próprio erro */ }
      busy = false; setRefreshing(false); setDistance(0);
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [ref]);

  return { distance, refreshing };
}
