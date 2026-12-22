import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import './kpi-carousel.css';

export interface KpiItem {
  id: string;
  label: string;
  value: number | string;
  note: string;
  icon?: ReactNode;
}

/** Ângulo, profundidade, escala e opacidade por distância do centro (0, 1, 2+ cards). */
const STOPS = [
  { rotate: 0, z: 0, scale: 1, opacity: 1 },
  { rotate: 40, z: -120, scale: 0.88, opacity: 0.65 },
  { rotate: 50, z: -220, scale: 0.78, opacity: 0.3 },
];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Carrossel 3D (estilo cover flow): um card na frente, os outros girados atrás.
 * Rolagem nativa com encaixe (momentum do próprio Android/iOS); um único rAF por evento de rolagem
 * escreve os transforms direto no elemento interno de cada card, sem re-render do React.
 */
export function KpiCarousel({ items, label }: { items: KpiItem[]; label: string }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const frame = useRef(0);
  const [active, setActive] = useState(0);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const paint = useCallback(() => {
    frame.current = 0;
    const track = trackRef.current;
    if (!track) return;
    const center = track.scrollLeft + track.clientWidth / 2;
    let nearest = 0;
    let best = Infinity;
    cardRefs.current.forEach((inner, index) => {
      const slide = inner?.parentElement;
      if (!inner || !slide) return;
      const slideCenter = slide.offsetLeft + slide.offsetWidth / 2;
      const offset = (slideCenter - center) / slide.offsetWidth; // em "cards"
      const distance = Math.min(Math.abs(offset), 2);
      if (Math.abs(offset) < best) { best = Math.abs(offset); nearest = index; }
      if (reduced) { inner.style.transform = ''; inner.style.opacity = ''; return; }
      const step = Math.min(Math.floor(distance), 1);
      const t = distance - step;
      const from = STOPS[step];
      const to = STOPS[step + 1];
      const rotate = lerp(from.rotate, to.rotate, t) * (offset > 0 ? -1 : 1);
      const z = lerp(from.z, to.z, t);
      const scale = lerp(from.scale, to.scale, t);
      inner.style.transform = `translateZ(${z}px) rotateY(${rotate}deg) scale(${scale})`;
      inner.style.opacity = String(lerp(from.opacity, to.opacity, t));
      slide.style.zIndex = String(100 - Math.round(distance * 10));
    });
    setActive(previous => (previous === nearest ? previous : nearest));
  }, [reduced]);

  const schedule = useCallback(() => {
    if (!frame.current) frame.current = requestAnimationFrame(paint);
  }, [paint]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    paint();
    track.addEventListener('scroll', schedule, { passive: true });
    const resize = new ResizeObserver(schedule);
    resize.observe(track);
    return () => {
      track.removeEventListener('scroll', schedule);
      resize.disconnect();
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [paint, schedule]);

  const goTo = (index: number) => {
    const track = trackRef.current;
    const slide = cardRefs.current[index]?.parentElement;
    if (!track || !slide) return;
    const left = slide.offsetLeft + slide.offsetWidth / 2 - track.clientWidth / 2;
    track.scrollTo({ left, behavior: reduced ? 'auto' : 'smooth' });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') { event.preventDefault(); goTo(Math.min(active + 1, items.length - 1)); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); goTo(Math.max(active - 1, 0)); }
  };

  return (
    <section className="kpi-carousel" role="region" aria-roledescription="carrossel" aria-label={label}>
      <div ref={trackRef} className="kpi-carousel-track" tabIndex={0} onKeyDown={onKeyDown}>
        {items.map((item, index) => (
          <div
            key={item.id}
            className="kpi-carousel-slide"
            role="group"
            aria-roledescription="slide"
            aria-label={`${index + 1} de ${items.length}: ${item.label}`}
            onClick={() => { if (index !== active) goTo(index); }}
          >
            <div ref={element => { cardRefs.current[index] = element; }} className="kpi-carousel-card">
              <div className="kpi-carousel-head">
                <span className="kpi-carousel-label">{item.label}</span>
                {item.icon && <span className="kpi-carousel-icon" aria-hidden="true">{item.icon}</span>}
              </div>
              <strong className="kpi-carousel-value">{item.value}</strong>
              <span className="kpi-carousel-note">{item.note}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="kpi-carousel-dots" role="tablist" aria-label="Escolher indicador">
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={index === active}
            aria-label={item.label}
            className="kpi-carousel-dot"
            onClick={() => goTo(index)}
          />
        ))}
      </div>
      <p className="sr-only" aria-live="polite">{items[active] ? `${items[active].label}: ${items[active].value}` : ''}</p>
    </section>
  );
}

/** true no celular (até 1023px), acompanhando mudanças de tamanho. */
export function useIsMobileLayout() {
  const query = '(max-width: 1023px)';
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches);
  useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) return;
    const update = () => setMobile(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return Boolean(mobile);
}
