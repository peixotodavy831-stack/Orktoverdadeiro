import type { ProductView } from '../types';
import type { OrktoIconName } from '../icons/orkto-icon';

export interface NavigationItem {
  id: string;
  label: string;
  icon: OrktoIconName;
  view?: ProductView;
  availability: 'available' | 'not_available';
  hint?: string;
}

export interface NavigationSection {
  label: string;
  items: NavigationItem[];
}

// Menu enxuto: só o que o técnico usa todo dia fica à vista. O resto continua
// registrado e acessível em "Mais"; nada foi removido nem teve permissão alterada.
export const primaryNavigation: NavigationSection[] = [
  {
    label: 'Operação',
    items: [
      { id: 'today', label: 'Hoje', icon: 'today', view: 'dashboard', availability: 'available' },
      { id: 'inbox', label: 'Conversas', icon: 'inbox', view: 'conversations', availability: 'available' },
      { id: 'proposals', label: 'Orçamentos', icon: 'proposals', view: 'quotes', availability: 'available' },
      { id: 'clients', label: 'Clientes', icon: 'clients', view: 'clients', availability: 'available' },
    ],
  },
  {
    label: 'Vender',
    items: [
      { id: 'catalog', label: 'Catálogo', icon: 'catalog', view: 'services', availability: 'available' },
    ],
  },
  {
    label: 'Empresa e conta',
    items: [
      { id: 'settings', label: 'Configurações', icon: 'settings', view: 'settings', availability: 'available' },
      { id: 'profile', label: 'Perfil', icon: 'profile', view: 'profile', availability: 'available' },
      { id: 'billing', label: 'Plano & Cobrança', icon: 'billing', view: 'billing', availability: 'available' },
    ],
  },
  {
    label: 'Avançado',
    items: [
      { id: 'deals', label: 'Negócios', icon: 'deals', view: 'deals', availability: 'available' },
      { id: 'wia', label: 'WIA', icon: 'wia', view: 'wia', availability: 'available' },
      { id: 'reports', label: 'Relatórios', icon: 'reports', view: 'analytics', availability: 'available' },
      { id: 'integrations', label: 'Integrações', icon: 'integrations', view: 'integrations', availability: 'available' },
      { id: 'team', label: 'Equipe', icon: 'team', view: 'team', availability: 'available' },
    ],
  },
];

export const secondaryNavigation: NavigationItem[] = [
  { id: 'audit', label: 'Auditoria', icon: 'audit', view: 'audit', availability: 'available' },
  { id: 'help', label: 'Ajuda', icon: 'help', view: 'help', availability: 'available' },
];

export const getActiveNavigationId = (view: string) => {
  if (view === 'dashboard') return 'today';
  if (view === 'conversations' || view === 'conversation') return 'inbox';
  if (view === 'wia') return 'wia';
  if (view === 'quotes' || view === 'create_quote' || view === 'quote_detail') return 'proposals';
  if (view === 'services') return 'catalog';
  if (view === 'analytics') return 'reports';
  if (view === 'billing') return 'billing';
  if (view === 'internal_finance') return 'finance';
  return view;
};

export const quickCreateItems = [
  { id: 'client', label: 'Novo cliente', view: 'clients' as ProductView, availability: 'available' as const },
  { id: 'deal', label: 'Novo negócio', view: 'deals' as ProductView, availability: 'available' as const },
  { id: 'proposal', label: 'Nova proposta', view: 'create_quote' as ProductView, availability: 'available' as const },
  { id: 'interaction', label: 'Nova interação', view: 'conversations' as ProductView, availability: 'not_available' as const, hint: 'A criação de uma conversa ainda depende de um fluxo de abertura confirmado.' },
];
