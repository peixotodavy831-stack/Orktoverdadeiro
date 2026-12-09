import { createElement, type ComponentPropsWithoutRef, type ElementType } from 'react';
import { cn } from '@/src/lib/utils';

/**
 * Squircle: cantos contínuos como melhoria progressiva.
 * O `border-radius` circular é o fallback (Safari/Firefox hoje); em navegadores com
 * `corner-shape` (Chrome/Edge 139+) a classe `squircle` do index.css liga o canto contínuo.
 * Escala de raios (tokens): chip 8 · control 12 · card 16 · panel 20 · sheet 28 · pílula (full).
 */
export type SquircleRadius = 'chip' | 'control' | 'card' | 'panel' | 'sheet';

const RADIUS_CLASS: Record<SquircleRadius, string> = {
  chip: 'rounded-chip',
  control: 'rounded-control',
  card: 'rounded-card',
  panel: 'rounded-panel',
  sheet: 'rounded-sheet',
};

type Props<T extends ElementType> = {
  as?: T;
  radius?: SquircleRadius;
  className?: string;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'radius' | 'className'>;

export function Squircle<T extends ElementType = 'div'>({ as, radius = 'card', className, ...rest }: Props<T>) {
  const Tag = (as ?? 'div') as ElementType;
  const props = { ...rest, className: cn(RADIUS_CLASS[radius], 'squircle', className) };
  return createElement(Tag, props);
}

/**
 * Avatar de contato: raio ~28% do lado (rounded-[28%]) em vez de círculo, como no estudo de squircle.
 * Sem suporte a corner-shape vira um quadrado arredondado, que também funciona.
 */
export function Avatar({ label, size = 40, className }: { label: string; size?: number; className?: string }) {
  const initials = label.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || '?';
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.36)) }}
      className={cn('squircle inline-flex shrink-0 select-none items-center justify-center rounded-[28%] bg-surface-2 font-semibold text-fg-2 ring-1 ring-inset ring-line-strong', className)}
    >
      {initials}
    </span>
  );
}
