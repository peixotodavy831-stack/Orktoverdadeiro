import React from 'react';
import { Home, MessageSquare, Plus, FileText } from 'lucide-react';
import { Dock, DockIcon, DockItem, DockLabel } from './dock';
import WiaMark from '../wia/WiaMark';

interface TubelightNavbarProps {
  currentView: 'landing' | 'auth' | 'dashboard' | 'quotes' | 'create_quote' | 'quote_detail' | 'clients' | 'services' | 'settings' | 'analytics' | 'billing' | 'conversations' | 'inbox';
  setCurrentView: (view: any) => void;
  setSelectedQuoteId: (id: any) => void;
  /** Aprovações pendentes (badge em Conversas). */
  pendingCount?: number;
}

export default function TubelightNavbar({
  currentView,
  setCurrentView,
  setSelectedQuoteId,
  pendingCount = 0,
}: TubelightNavbarProps) {
  const navItems = [
    { id: 'dashboard', label: 'Painel', icon: Home, view: 'dashboard' as const },
    { id: 'quotes', label: 'Orçamentos', icon: FileText, view: 'quotes' as const },
    { id: 'create_quote', label: 'Novo', icon: Plus, view: 'create_quote' as const, isSpecial: true },
    { id: 'inbox', label: 'Conversas', icon: MessageSquare, view: 'inbox' as const },
    { id: 'conversations', label: 'WIA', icon: WiaMark, view: 'conversations' as const, isWia: true },
  ];

  const handleTabClick = (item: typeof navItems[0]) => {
    setSelectedQuoteId(null);
    if (item.view) setCurrentView(item.view);
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[100] flex justify-center px-3 lg:hidden">
      <Dock className="pointer-events-auto pb-0.5" panelHeight={54} magnification={56} distance={82}>
        {navItems.map((item) => {
          const isActive = currentView === item.id;
          const Icon = item.icon;
          return (
            <DockItem key={item.id} className="h-[52px]">
              <DockLabel>{item.label}</DockLabel>
              <DockIcon>
                <button
                  id={`dock-btn-${item.id}`}
                  type="button"
                  onClick={() => handleTabClick(item)}
                  aria-label={item.id === 'inbox' && pendingCount > 0 ? `${item.label}, ${pendingCount} ${pendingCount === 1 ? 'aprovação pendente' : 'aprovações pendentes'}` : item.label}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex h-full w-full touch-manipulation items-center justify-center rounded-2xl border transition-colors active:scale-95 ${
                    item.isSpecial
                      ? 'border-accent bg-accent text-on-accent shadow-[0_6px_18px_rgba(255,138,0,0.35)]'
                      : isActive
                        ? 'border-accent/40 bg-accent/15 text-accent dark:bg-accent/20'
                        : 'border-zinc-200 bg-zinc-100 text-zinc-500 hover:text-zinc-900 dark:border-line dark:bg-surface-2 dark:text-zinc-400 dark:hover:text-white'
                  }`}
                  style={{ WebkitTapHighlightColor: 'transparent' }}
                >
                  {item.isWia ? <WiaMark size={28} className="h-7 w-7 rounded-md" /> : <Icon className="h-6 w-6 stroke-[2.3]" />}
                  {item.id === 'inbox' && pendingCount > 0 && (
                    <span aria-hidden="true" className="absolute -right-1 -top-1 min-w-5 rounded-full bg-accent px-1.5 py-0.5 text-center text-xs font-bold leading-none text-on-accent">
                      {pendingCount}
                    </span>
                  )}
                  {isActive && !item.isSpecial && (
                    <span className="absolute -bottom-1 h-1 w-1 rounded-full bg-accent" />
                  )}
                </button>
              </DockIcon>
            </DockItem>
          );
        })}
      </Dock>
    </div>
  );
}
