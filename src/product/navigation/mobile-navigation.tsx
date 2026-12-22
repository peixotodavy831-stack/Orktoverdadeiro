import {useModalFocus as useModalKeyboard} from '../ui/use-modal-focus';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowRight, ChevronRight, MoreHorizontal, Plus, X } from 'lucide-react';
import { OrktoIcon } from '../icons/orkto-icon';
import { quickCreateItems, getActiveNavigationId } from './navigation-config';
import type { ProductView } from '../types';
import {NavigationDirectory} from './navigation-directory-view';
import { hapticTap } from '../../lib/native-shell';

interface MobileNavigationProps {
  currentView: ProductView;
  onNavigate: (view: ProductView) => void;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  onSignOut: () => void;
  onQuickCreate?: (id: string, view: ProductView) => void;
  /** Selo numérico por aba (ex.: mensagens não lidas em Conversas). */
  badges?: Record<string, number>;
}

const dock = [
  { id: 'today', label: 'Hoje', icon: 'today' as const, view: 'dashboard' as ProductView },
  { id: 'inbox', label: 'Conversas', icon: 'inbox' as const, view: 'conversations' as ProductView },
  { id: 'proposals', label: 'Orçamentos', icon: 'proposals' as const, view: 'quotes' as ProductView },
  { id: 'clients', label: 'Clientes', icon: 'clients' as const, view: 'clients' as ProductView },
  { id: 'more', label: 'Mais', icon: null, view: null },
];


export function MobileNavigation({ currentView, onNavigate, menuOpen, onMenuOpenChange, onSignOut, onQuickCreate, badges }: MobileNavigationProps) {
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const quickRef = useRef<HTMLDivElement>(null);
  const activeId = getActiveNavigationId(currentView);
  const moreActive = !dock.some(item => item.id === activeId);
  const hideDock = currentView === 'conversation';

  useModalKeyboard(menuOpen, () => onMenuOpenChange(false), menuRef);
  useModalKeyboard(quickCreateOpen, () => setQuickCreateOpen(false), quickRef);

  const navigate = (view: ProductView) => {
    onNavigate(view);
    onMenuOpenChange(false);
    setQuickCreateOpen(false);
  };

  const handlePanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' && (event.target as HTMLElement).getAttribute('data-action') === 'menu-item-disabled') event.preventDefault();
  };

  return (
    <>
      {!hideDock && <nav className="orkto-mobile-dock fixed inset-x-0 bottom-0 z-[90] border-t orkto-product-border orkto-product-surface lg:hidden" aria-label="Navegação móvel principal">
        <div className="mx-auto grid h-16 max-w-xl grid-cols-5 items-center px-2">
          {dock.map(item => {
            const active = activeId === item.id;
            if (item.id === 'more') return <button key={item.id} type="button" onClick={() => { hapticTap(); onMenuOpenChange(true); }} aria-label="Mais módulos" aria-haspopup="dialog" aria-expanded={menuOpen} aria-current={moreActive ? 'page' : undefined} style={moreActive ? {color: 'var(--orkto-brand-text)'} : undefined} className={`orkto-tab relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10px] ${moreActive ? 'font-semibold' : 'orkto-product-muted'}`}><span className="orkto-tab-icon"><MoreHorizontal size={24} aria-hidden="true" /></span><span>Mais</span></button>;
            const badge = badges?.[item.id] ?? 0;
            return <button key={item.id} type="button" onClick={() => { if (!item.view) return; if (!active) hapticTap(); navigate(item.view); }} aria-current={active ? 'page' : undefined} aria-label={badge > 0 ? `${item.label}, ${badge} não lida${badge === 1 ? '' : 's'}` : item.label} className={`orkto-tab relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10px] ${active ? 'font-semibold' : 'orkto-product-muted'}`} style={active ? { color: 'var(--orkto-brand-text)' } : undefined}>
              {item.icon && <span className="orkto-tab-icon relative"><OrktoIcon name={item.icon} size={22} />{badge > 0 && <span aria-hidden="true" className="orkto-tab-badge">{badge > 99 ? '99+' : badge}</span>}</span>}
              <span>{item.label}</span>
              {active && <span className="sr-only">Selecionado</span>}
            </button>;
          })}
        </div>
      </nav>}

      {menuOpen && <div className="fixed inset-0 z-[140] lg:hidden" onMouseDown={event => { if (event.target === event.currentTarget) onMenuOpenChange(false); }}>
        <div className="absolute inset-0 bg-[var(--orkto-overlay)]" aria-hidden="true" onMouseDown={() => onMenuOpenChange(false)} />
        <section ref={menuRef} role="dialog" aria-modal="true" aria-labelledby="mobile-menu-title" onKeyDown={handlePanelKeyDown} className="orkto-mobile-sheet orkto-ios-sheet absolute inset-x-0 bottom-0 flex flex-col overflow-hidden">
          <div className="orkto-ios-grabber" aria-hidden="true" />
          <div className="orkto-ios-sheet-head">
            <span aria-hidden="true" />
            <h2 id="mobile-menu-title">Mais</h2>
            <button type="button" data-autofocus="true" onClick={() => onMenuOpenChange(false)} aria-label="Fechar menu" className="orkto-ios-text-button">Fechar</button>
          </div>
          <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain orkto-ios-sheet-body" aria-label="Todos os módulos">
            <NavigationDirectory currentView={currentView} onNavigate={navigate} variant="grouped"/>
            <section className="orkto-ios-group" aria-label="Criar">
              <ul className="orkto-ios-list"><li><button type="button" onClick={()=>{onMenuOpenChange(false);setQuickCreateOpen(true);}} className="orkto-ios-row"><span className="orkto-ios-row-icon" style={{background:'#8E8E93'}} aria-hidden="true"><Plus size={17}/></span><span className="orkto-ios-row-label">Outras criações</span><ChevronRight size={18} className="orkto-ios-chevron" aria-hidden="true"/></button></li></ul>
            </section>
            <section className="orkto-ios-group" aria-label="Conta">
              <ul className="orkto-ios-list"><li><button type="button" onClick={onSignOut} className="orkto-ios-row orkto-ios-row-danger"><OrktoIcon name="signout" size={18} />Sair</button></li></ul>
            </section>
          </nav>
        </section>
      </div>}

      {quickCreateOpen && <div className="fixed inset-0 z-[150] lg:hidden" onMouseDown={event => { if (event.target === event.currentTarget) setQuickCreateOpen(false); }}>
        <div className="absolute inset-0 bg-[var(--orkto-overlay)]" aria-hidden="true" onMouseDown={() => setQuickCreateOpen(false)} />
        <section ref={quickRef} role="dialog" aria-modal="true" aria-labelledby="quick-create-title" className="orkto-mobile-sheet absolute inset-x-0 bottom-0 rounded-t-2xl border-t p-4 pb-[max(16px,env(safe-area-inset-bottom))] orkto-product-border orkto-product-surface shadow-[var(--orkto-shadow-panel)]">
          <div className="mb-4 flex items-center justify-between"><div><p className="text-[10px] font-medium uppercase tracking-[0.14em] orkto-product-subtle">Atalho</p><h2 id="quick-create-title" className="mt-1 text-lg font-semibold">Criar novo</h2></div><button type="button" data-autofocus="true" onClick={() => setQuickCreateOpen(false)} aria-label="Fechar criação rápida" className="flex h-11 w-11 items-center justify-center rounded-lg orkto-product-muted hover:orkto-product-surface-muted"><X size={18} /></button></div>
          <ul className="space-y-2">
            {quickCreateItems.map(item => {
              const disabled = item.availability !== 'available';
              return <li key={item.id}><button type="button" disabled={disabled} data-action={disabled ? 'menu-item-disabled' : undefined} onClick={() => { if (disabled) return; onQuickCreate?.(item.id, item.view); navigate(item.view); }} title={disabled ? item.hint : undefined} className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border px-3 text-left text-sm orkto-product-border ${disabled ? 'cursor-not-allowed opacity-55' : 'orkto-product-surface hover:orkto-product-surface-muted'}`}><span>{item.label}{disabled && item.hint && <span className="mt-0.5 block text-[11px] orkto-product-subtle">{item.hint}</span>}</span>{!disabled && <ArrowRight size={16} className="orkto-product-muted" />}</button></li>;
            })}
          </ul>
        </section>
      </div>}
    </>
  );
}
