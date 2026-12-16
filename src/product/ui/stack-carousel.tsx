import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

/** Posição visual de um card em relação ao que está no centro (d = 0 é o card da frente). */
export function stackStyle(d: number, reduceMotion: boolean) {
  const clamped = Math.max(-2, Math.min(2, d));
  const a = Math.abs(clamped);
  return {
    transform: reduceMotion
      ? `scale(${1 - 0.04 * a})`
      : `translateX(${(-clamped * 12).toFixed(2)}%) scale(${(1 - 0.08 * a).toFixed(3)}) rotateY(${(-clamped * 12).toFixed(2)}deg)`,
    opacity: Math.max(0.3, 1 - 0.35 * a),
    zIndex: 10 - Math.round(a),
  };
}

/**
 * Carrossel de cards empilhados para o celular (um card na frente, os outros atrás, o dedo gira).
 * No computador vira uma grade normal (as classes de CSS só agem em telas estreitas).
 */
export function StackCarousel({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  const items = Children.toArray(children);
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const update = useCallback(() => {
    const el = scroller.current;
    if (!el || el.scrollWidth <= el.clientWidth + 1) return;
    const cards = Array.from(el.children) as HTMLElement[];
    if (cards.length === 0) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const first = cards[0];
    const step = first.offsetWidth + parseFloat(getComputedStyle(el).columnGap || '0');
    const position = el.scrollLeft / step;
    cards.forEach((card, index) => {
      const style = stackStyle(position - index, reduce);
      card.style.transform = style.transform;
      card.style.opacity = String(style.opacity);
      card.style.zIndex = String(style.zIndex);
    });
    setActive(Math.max(0, Math.min(cards.length - 1, Math.round(position))));
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    update();
    el.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { cancelAnimationFrame(frame); el.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); };
  }, [update, items.length]);

  const goTo = (index: number) => {
    const el = scroller.current;
    const card = el?.children[index] as HTMLElement | undefined;
    if (!el || !card) return;
    el.scrollTo({ left: card.offsetLeft - (el.clientWidth - card.offsetWidth) / 2, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  return (
    <div className="orkto-stack-wrap">
      <div
        ref={scroller}
        role="group"
        aria-roledescription="carrossel"
        aria-label={label}
        tabIndex={0}
        onKeyDown={event => {
          if (event.key === 'ArrowRight') { event.preventDefault(); goTo(Math.min(items.length - 1, active + 1)); }
          if (event.key === 'ArrowLeft') { event.preventDefault(); goTo(Math.max(0, active - 1)); }
        }}
        className={`orkto-stack ${className}`}
      >
        {items.map((child, index) => (
          <div key={index} role="group" aria-roledescription="cartão" aria-label={`${index + 1} de ${items.length}`} className="orkto-stack-card">{child}</div>
        ))}
      </div>
      {items.length > 1 && (
        <div className="orkto-stack-dots" role="group" aria-label="Escolher cartão">
          {items.map((_, index) => (
            <button key={index} type="button" aria-label={`Ir para o cartão ${index + 1}`} aria-disabled={index === active} data-active={index === active} onClick={() => goTo(index)} />
          ))}
        </div>
      )}
    </div>
  );
}
