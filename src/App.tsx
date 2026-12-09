import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Timestamp } from './types';
import {
  Zap,
  Home,
  Users,
  Receipt,
  Settings as SettingsIcon,
  Menu,
  X,
  Sun,
  Moon,
  LogOut as LogOutIcon,
  CheckCircle,
  Clock,
  Sparkles,
  Phone,
  DollarSign,
  Briefcase,
  AlertCircle,
  XCircle,
  FileText,
  BarChart3,
  HeartHandshake,
  Plus,
  CreditCard,
  Coins,
  PanelLeftClose,
  PanelLeftOpen,
  MessageSquare
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Quote, SavedClient, SavedService, UserProfile } from './types';
import { formatBRL, formatPhone } from './utils/format';
import { supabase } from './lib/supabase';
import { useInbox } from './hooks/useInbox';

// Core UI Modules (kept as static — always needed)
import LandingPage from './components/LandingPage';
import OrktoLogo from './components/OrktoLogo';
import TubelightNavbar from './components/ui/tubelight-navbar';
import LiquidMorphFloatingMenu from './components/ui/liquid-morph-floating-menu';
import WiaMark from './components/wia/WiaMark';

// Client proposal view (public, no auth)
import ClientProposalView from './components/ClientProposalView';

// Lazy-loaded pages (code-split)
const Dashboard = lazy(() => import('./components/Dashboard'));
const Auth = lazy(() => import('./components/Auth'));
const DemoExperience = lazy(() => import('./components/DemoExperience'));
const CreateQuote = lazy(() => import('./components/CreateQuote'));
const QuoteDetail = lazy(() => import('./components/QuoteDetail'));
const ClientsPage = lazy(() => import('./components/ClientsPage'));
const ServicesPage = lazy(() => import('./components/ServicesPage'));
const SettingsPage = lazy(() => import('./components/SettingsPage'));
const BillingPage = lazy(() => import('./components/BillingPage'));
const AnalyticsPage = lazy(() => import('./components/AnalyticsPage'));
const QuotesPage = lazy(() => import('./components/QuotesPage'));
const WiaContactPage = lazy(() => import('./components/wia/WiaContactPage'));
const InboxPage = lazy(() => import('./components/inbox/InboxPage'));

function PageFallback() {
  return (
    <div className="flex items-center justify-center min-h-[60vh] text-zinc-500 text-xs font-bold uppercase tracking-widest">
      <div className="flex flex-col items-center gap-4 rounded-3xl border border-zinc-200 bg-white px-8 py-7 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/50">
        <div className="relative h-9 w-9">
          <div className="absolute inset-0 rounded-full border-2 border-zinc-200 dark:border-zinc-800" />
          <div className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-[#FF9F1C]" />
        </div>
        Preparando sua tela...
      </div>
    </div>
  );
}

export default function App() {
  const [demoView, setDemoView] = useState<'dashboard' | 'proposal' | null>(null);
  const getMillis = (dateObj: any): number => {
    if (!dateObj) return 0;
    if (typeof dateObj.toMillis === 'function') return dateObj.toMillis();
    if (typeof dateObj.toDate === 'function') return dateObj.toDate().getTime();
    if (dateObj.seconds) return dateObj.seconds * 1000 + Math.floor((dateObj.nanoseconds || 0) / 1000000);
    const d = new Date(dateObj);
    return isNaN(d.getTime()) ? 0 : d.getTime();
  };

  const mapApiQuote = (q: any): Quote => ({
    id: q.id,
    userId: q.user_id,
    quoteNumber: q.quote_number,
    clientName: q.client_name,
    clientPhone: q.client_phone,
    clientEmail: q.client_email || '',
    clientCompany: q.client_company || '',
    clientVehicleOrService: q.client_vehicle_or_service || '',
    notes: q.notes || '',
    items: Array.isArray(q.items) ? q.items : (() => { try { return JSON.parse(q.items || '[]'); } catch { return []; } })(),
    subtotal: Number(q.subtotal) || 0,
    discountTotal: Number(q.discount_total) || 0,
    taxes: Number(q.taxes) || 0,
    total: Number(q.total) || 0,
    validValueDays: q.valid_value_days || 15,
    paymentInstructions: q.payment_instructions || '',
    status: q.status || 'draft',
    createdAt: q.created_at ? Timestamp.fromDate(new Date(q.created_at)) : Timestamp.now(),
    updatedAt: q.updated_at ? Timestamp.fromDate(new Date(q.updated_at)) : Timestamp.now(),
    sentAt: q.sent_at ? Timestamp.fromDate(new Date(q.sent_at)) : null,
    retentionExpiresAt: q.retention_expires_at || null,
    viewedAt: q.viewed_at ? Timestamp.fromDate(new Date(q.viewed_at)) : null,
    approvedAt: q.approved_at ? Timestamp.fromDate(new Date(q.approved_at)) : null,
    rejectedAt: q.rejected_at ? Timestamp.fromDate(new Date(q.rejected_at)) : null,
  });

  // Navigation & Viewing states
    const [currentView, setCurrentView] = useState<'landing' | 'auth' | 'dashboard' | 'quotes' | 'create_quote' | 'quote_detail' | 'clients' | 'services' | 'settings' | 'analytics' | 'billing' | 'conversations' | 'inbox'>('landing');
  const [selectedQuoteId, setSelectedQuoteId] = useState<string | null>(null);
  const [duplicateQuoteSource, setDuplicateQuoteSource] = useState<Quote | null>(null);
  const [editQuoteSource, setEditQuoteSource] = useState<Quote | null>(null);

  // Dark/Light Theme Custom State
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('orkto_dark_mode');
    return saved !== 'false'; // defaults to true for premium dark branding
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
    localStorage.setItem('orkto_dark_mode', String(darkMode));
  }, [darkMode]);

  // Auth & Profile state
  const [user, setUser] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  // Listen for Supabase auth state changes on mount.
  // F-03: os dados do usuário só são carregados quando o user.id muda. Eventos como
  // TOKEN_REFRESHED, retorno de foco da aba e o INITIAL_SESSION duplicado do boot
  // apenas atualizam o token, sem refazer todo o loadUserData.
  const loadedUserIdRef = useRef<string | null>(null);
  useEffect(() => {
    const applySession = (session: Session | null) => {
      if (session?.user) {
        const u = session.user;
        setAccessToken(session.access_token);
        setUser((prev: any) => prev?.uid === u.id
          ? prev
          : { uid: u.id, displayName: u.user_metadata?.full_name || u.email?.split('@')[0] || 'Usuário', email: u.email, photoURL: u.user_metadata?.avatar_url || null });
        setCurrentView(current => current === 'landing' || current === 'auth' ? 'dashboard' : current);
        if (loadedUserIdRef.current !== u.id) {
          loadedUserIdRef.current = u.id;
          loadUserProfile(u.id, u);
        }
      } else {
        loadedUserIdRef.current = null;
        setUser(null);
        setUserProfile(null);
        setAccessToken(null);
        setQuotes([]);
        setClients([]);
        setServices([]);
        setSelectedConversationId(null);
      }
    };

    supabase.auth.getSession()
      .then(({ data: { session } }) => { if (session?.user) applySession(session); })
      .catch(err => console.error('[ORKTO] getSession error:', err))
      .finally(() => setAuthLoading(false));

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => applySession(session));

    return () => subscription.unsubscribe();
  }, []);

  const loadUserProfile = async (uid: string, authUser?: any) => {
    const { data } = await supabase.from('profiles').select('id, display_name, email, photo_url, created_at, onboarding_completed, company_name, tax_id, company_logo, whatsapp_number, whatsapp_template, payment_info, quote_color, address, profession, brand_name, brand_tone, active_plan, plan_period').eq('id', uid).maybeSingle();
    if (data) {
      const profile: UserProfile = {
        uid: data.id,
        displayName: data.display_name || '',
        email: data.email || '',
        photoURL: data.photo_url || null,
        createdAt: data.created_at ? Timestamp.fromDate(new Date(data.created_at)) : Timestamp.now(),
        onboardingCompleted: data.onboarding_completed || false,
        companyName: data.company_name || '',
        taxID: data.tax_id || '',
        companyLogo: data.company_logo || '',
        whatsappNumber: data.whatsapp_number || '',
        whatsappTemplate: data.whatsapp_template || '',
        paymentInfo: data.payment_info || '',
        quoteColor: data.quote_color || '#FF9F1C',
        address: data.address || '',
        profession: data.profession || '',
        brandName: data.brand_name || '',
        brandTone: data.brand_tone || 'comercial',
        activePlan: data.active_plan || 'free',
        planPeriod: data.plan_period || 'monthly',
      };
      setUserProfile(profile);
      loadUserData(uid);
    } else {
      const defaultProfile: UserProfile = {
        uid,
        displayName: authUser?.user_metadata?.full_name || authUser?.email?.split('@')[0] || '',
        email: authUser?.email || '',
        photoURL: authUser?.user_metadata?.avatar_url || null,
        createdAt: Timestamp.now(),
        onboardingCompleted: false,
        activePlan: 'free',
      };
      setUserProfile(defaultProfile);
    }
  };

  const loadUserData = async (uid: string) => {
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      const authHeaders: Record<string, string> = token ? { 'Authorization': `Bearer ${token}` } : {};
      const fetchQuotePages = async () => {
        const rows: any[] = [];
        const pageSize = 250;
        for (let offset = 0; ; offset += pageSize) {
          const response = await fetch(`/api/quotes/list?offset=${offset}&limit=${pageSize}`, { headers: authHeaders });
          if (!response.ok) throw new Error('Não foi possível carregar os orçamentos.');
          const page = await response.json();
          rows.push(...page);
          if (page.length < pageSize) return rows;
        }
      };
      const fetchTablePages = async (table: 'clients' | 'services') => {
        const rows: any[] = [];
        const pageSize = 500;
        for (let offset = 0; ; offset += pageSize) {
          const { data, error } = await supabase.from(table).select('*').eq('user_id', uid).order('created_at', { ascending: false }).range(offset, offset + pageSize - 1);
          if (error) throw error;
          rows.push(...(data || []));
          if (!data || data.length < pageSize) return rows;
        }
      };
      const [quotesRes, clientsRes, servicesRes] = await Promise.all([
              fetchQuotePages(),
              fetchTablePages('clients'),
              fetchTablePages('services'),
            ]);

            const mappedQuotes: Quote[] = quotesRes.map(mapApiQuote);
            setQuotes(mappedQuotes);

            const mappedClients: SavedClient[] = clientsRes.map((c: any) => ({
                id: c.id,
                userId: c.user_id,
                name: c.name,
                phone: c.phone,
                company: c.company || '',
                vehicleOrService: c.vehicle_or_service || '',
                notes: c.notes || '',
                createdAt: c.created_at ? Timestamp.fromDate(new Date(c.created_at)) : Timestamp.now(),
                updatedAt: c.updated_at ? Timestamp.fromDate(new Date(c.updated_at)) : Timestamp.now(),
              }));
            setClients(mappedClients);

            const mappedServices: SavedService[] = servicesRes.map((s: any) => ({
                id: s.id,
                userId: s.user_id,
                name: s.name,
                description: s.description || '',
                unitPrice: Number(s.unit_price) || 0,
                category: s.category || 'Outros Serviços',
                createdAt: s.created_at ? Timestamp.fromDate(new Date(s.created_at)) : Timestamp.now(),
                updatedAt: s.updated_at ? Timestamp.fromDate(new Date(s.updated_at)) : Timestamp.now(),
              }));
            setServices(mappedServices);
          } catch (err) {
            console.error('Error loading user data:', err);
          }
        };


  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [loading, setLoading] = useState(false);

  // Persistent in-memory states
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [clients, setClients] = useState<SavedClient[]>([]);
  const [services, setServices] = useState<SavedService[]>([]);

  // F-05: o perfil (CNPJ/CPF, telefone, endereço, PIX) não é mais persistido em localStorage.
  // Remove cópias legadas deixadas por versões anteriores.
  useEffect(() => {
    try { localStorage.removeItem('orkto_profile'); } catch { /* storage indisponível */ }
  }, []);

  // Conversation/Inbox tracking state
  // Fonte única de dados da Inbox (conversas/aprovações): useInbox. Aprovações pendentes
  // alimentam o badge de "Conversas"; a lista de conversas só carrega com a tela aberta.
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const inbox = useInbox({
    enabled: !!user,
    conversationsEnabled: currentView === 'inbox',
    selectedConversationId,
  });
  const [proposalSlug, setProposalSlug] = useState<string | null>(null);

  useEffect(() => {
    const path = window.location.pathname;
    const match = path.match(/^\/p\/([a-zA-Z0-9]+)$/);
    if (match) setProposalSlug(match[1]);
  }, []);

  // Public checkout state (?quoteId=XYZ)
  const [publicQuoteId, setPublicQuoteId] = useState<string | null>(null);
  const [publicQuote, setPublicQuote] = useState<Quote | null>(null);
  const [publicQuoteUser, setPublicQuoteUser] = useState<UserProfile | null>(null);
  const [publicQuoteLoading, setPublicQuoteLoading] = useState(false);
  const [publicClientFeedback, setPublicClientFeedback] = useState<'approved' | 'rejected' | null>(null);
  const [acceptModalOpen, setAcceptModalOpen] = useState(false);
  const [approverName, setApproverName] = useState('');
  const [acceptTermsCheckbox, setAcceptTermsCheckbox] = useState(false);
  const [showPixDetails, setShowPixDetails] = useState(false);
  const [isPixPaid, setIsPixPaid] = useState(false);
  const [pixData, setPixData] = useState<{qrCode: string | null; key: string | null; paymentId: string} | null>(null);
  const [pixLoading, setPixLoading] = useState(false);
  const [pixError, setPixError] = useState('');

  // Toast state
  const [toast, setToast] = useState<{message: string; type: 'success' | 'error' | 'info'} | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // F-04: exclusão/atualização de orçamento só mexem no estado depois de response.ok.
  // Em erro, o estado não é alterado (nada a reverter) e o usuário recebe aviso.
  const authedJsonHeaders = async (): Promise<Record<string, string>> => {
    const token = (await supabase.auth.getSession()).data.session?.access_token;
    return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  };

  const deleteQuoteRemote = async (quoteId: string): Promise<boolean> => {
    try {
      const response = await fetch('/api/quotes/' + encodeURIComponent(quoteId), { method: 'DELETE', headers: await authedJsonHeaders() });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setQuotes(prev => prev.filter(q => q.id !== quoteId));
      return true;
    } catch (err) {
      console.error('[ORKTO] delete quote failed:', err);
      showToast('Não foi possível excluir o orçamento. Nada foi alterado; tente novamente.', 'error');
      return false;
    }
  };

  const updateQuoteRemote = async (updatedQuote: Quote): Promise<boolean> => {
    try {
      const response = await fetch('/api/quotes/' + encodeURIComponent(updatedQuote.id), {
        method: 'PUT',
        headers: await authedJsonHeaders(),
        body: JSON.stringify(updatedQuote),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setQuotes(prev => prev.map(item => item.id === updatedQuote.id ? updatedQuote : item));
      return true;
    } catch (err) {
      console.error('[ORKTO] update quote failed:', err);
      showToast('Não foi possível salvar a alteração do orçamento. Tente novamente.', 'error');
      return false;
    }
  };

  // Sidebar controls
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Onboarding controls
  const [onboardBusinessName, setOnboardBusinessName] = useState('');
  const [onboardTaxID, setOnboardTaxID] = useState('');
  const [onboardPhone, setOnboardPhone] = useState('');
  const [onboardAddress, setOnboardAddress] = useState('');
  const [onboardPix, setOnboardPix] = useState('');
  const [onboardProfession, setOnboardProfession] = useState('Oficina');
  const [onboardBrandName, setOnboardBrandName] = useState('');
  const [onboardBrandTone, setOnboardBrandTone] = useState<'formal' | 'técnico' | 'comercial' | 'criativo'>('comercial');
  const [onboardQuoteColor, setOnboardQuoteColor] = useState('#ff9f1c');
  const [onboardStep, setOnboardStep] = useState(1);
  const [onboardSubmitting, setOnboardSubmitting] = useState(false);

  // Onboarding step 3 — quick first quote
  const [oqClientName, setOqClientName] = useState('');
  const [oqClientPhone, setOqClientPhone] = useState('');
  const [oqService, setOqService] = useState('');
  const [oqValue, setOqValue] = useState('');
  const [oqCreating, setOqCreating] = useState(false);
  const [oqDone, setOqDone] = useState(false);

  // Sync initial onboarding values if profile updates
  useEffect(() => {
    if (userProfile && (!userProfile.onboardingCompleted || !userProfile.companyName || !userProfile.taxID)) {
      setOnboardBusinessName(userProfile.companyName || '');
      setOnboardTaxID(userProfile.taxID || '');
      setOnboardPhone(userProfile.whatsappNumber || '');
      setOnboardAddress(userProfile.address || '');
      setOnboardPix(userProfile.paymentInfo || '');
      setOnboardProfession(userProfile.profession || 'Oficina');
      setOnboardBrandName(userProfile.brandName || userProfile.companyName || '');
      setOnboardBrandTone(userProfile.brandTone || 'comercial');
      setOnboardQuoteColor(userProfile.quoteColor || '#ff9f1c');
    }
  }, [userProfile]);

  // Check URL query parameters for public quote approval view
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const quoteId = params.get('quoteId');
    if (quoteId) {
      setPublicQuoteId(quoteId);
      loadPublicQuote(quoteId);
    }
  }, []);

  const loadPublicQuote = async (quoteId: string) => {
    setPublicQuoteLoading(true);
    try {
      const res = await fetch(`/api/quote/public/${quoteId}`);
      if (!res.ok) {
        setPublicQuote(null);
        return;
      }
      const data = await res.json();

      const mappedQuote: Quote = {
        id: data.id,
        userId: '',
        quoteNumber: data.quote_number,
        clientName: data.client_name,
        clientPhone: data.client_phone,
        clientEmail: data.client_email || '',
        clientCompany: data.client_company || '',
        clientVehicleOrService: data.client_vehicle_or_service || '',
        notes: data.notes || '',
        items: Array.isArray(data.items) ? data.items : (() => { try { return JSON.parse(data.items || '[]'); } catch { return []; } })(),
        subtotal: Number(data.subtotal) || 0,
        discountTotal: Number(data.discount_total) || 0,
        taxes: Number(data.taxes) || 0,
        total: Number(data.total) || 0,
        validValueDays: data.valid_value_days || 15,
        paymentInstructions: data.payment_instructions || '',
        status: data.status || 'sent',
        createdAt: data.created_at ? Timestamp.fromDate(new Date(data.created_at)) : Timestamp.now(),
        updatedAt: data.updated_at ? Timestamp.fromDate(new Date(data.updated_at)) : Timestamp.now(),
      };

      const profiles = data.profiles;
      const mappedUser: UserProfile = {
        uid: '',
        displayName: '',
        email: '',
        photoURL: profiles?.company_logo || null,
        createdAt: Timestamp.now(),
        companyName: profiles?.company_name || '',
        quoteColor: profiles?.quote_color || '#FF9F1C',
        address: profiles?.address || '',
        whatsappNumber: profiles?.whatsapp_number || '',
        brandName: profiles?.brand_name || '',
      };

      setPublicQuote(mappedQuote);
      setPublicQuoteUser(mappedUser);
    } catch (err) {
      console.error("Error loading public quote:", err);
      setPublicQuote(null);
    } finally {
      setPublicQuoteLoading(false);
    }
  };

  const handleOnboardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOnboardSubmitting(true);

    try {
      if (!user?.uid) return;

      const profileData = {
        display_name: user.displayName || user.email?.split('@')[0] || 'Usuário',
        email: user.email || '',
        company_name: onboardBusinessName,
        tax_id: onboardTaxID,
        whatsapp_number: onboardPhone,
        address: onboardAddress,
        payment_info: onboardPix,
        profession: onboardProfession,
        brand_name: onboardBrandName || onboardBusinessName,
        brand_tone: onboardBrandTone,
        quote_color: onboardQuoteColor,
        onboarding_completed: true,
      };

      const session = (await supabase.auth.getSession()).data.session;
      if (!session?.access_token) throw new Error('Sua sessão expirou. Entre novamente.');
      const response = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(profileData),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || 'Não foi possível salvar os dados da empresa. Tente novamente.');
      }

      const updated: UserProfile = {
        uid: user.uid,
        displayName: user.displayName || user.email?.split('@')[0] || 'Usuário',
        email: user.email || '',
        photoURL: null,
        createdAt: Timestamp.now(),
        companyName: onboardBusinessName,
        taxID: onboardTaxID,
        whatsappNumber: onboardPhone,
        address: onboardAddress,
        paymentInfo: onboardPix,
        profession: onboardProfession,
        brandName: onboardBrandName || onboardBusinessName,
        brandTone: onboardBrandTone,
        quoteColor: onboardQuoteColor,
        onboardingCompleted: true,
        activePlan: 'free',
      };

      setUserProfile(updated);
      setOnboardStep(1);
      setCurrentView('dashboard');
      showToast('Empresa configurada com sucesso!', 'success');
    } catch (err) {
      console.error(err);
      showToast(err instanceof Error ? err.message : 'Erro ao concluir a configuração.', 'error');
    } finally {
      setOnboardSubmitting(false);
    }
  };

  const handleLoadAppMocks = async () => {
    try {
      setQuotes([]);
      setClients([]);
      setServices([]);
      showToast('Dados reiniciados!', 'info');
    } catch (err) {
      console.error("Error resetting data:", err);
    }
  };

  // Public billing action feedback handler
  const handlePublicStatusChange = async (newStatus: 'approved' | 'rejected') => {
    if (!publicQuote) return;
    try {
      const endpoint = newStatus === 'approved' ? 'approve' : 'reject';
      const res = await fetch(`/api/quote/${publicQuote.id}/${endpoint}`, { method: 'POST' });
      if (res.ok) {
        setPublicClientFeedback(newStatus);
        setPublicQuote({ ...publicQuote, status: newStatus });
      } else {
        const err = await res.json();
        console.error("Status change error:", err.error);
      }
    } catch (error) {
      console.error(error);
    }
  };

  // Demo login — calls server-side endpoint (credentials not in bundle)
  const handleDemoSignInSuccess = async () => {
    setDemoView('dashboard');
  };

  // Sign-in handler — NO auto-signup. Shows error for invalid credentials.
  const handleSignInSuccess = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) throw new Error('Sessão não encontrada. Entre novamente.');
      setCurrentView('dashboard');
    } catch (err: any) {
      console.error('Sign-in error:', err);
      showToast(err.message || 'Email ou senha inválidos', 'error');
    }
  };

  // Authenticate and return result (used by password step before showing success screen)
  const handleAuthenticate = async (email: string, password: string): Promise<{ error?: string }> => {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        return { error: 'Email ou senha inválidos' };
      }
      return {};
    } catch {
      return { error: 'Erro ao conectar ao servidor' };
    }
  };

  const handleSignUp = async (email: string, password: string, name: string) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: name.trim() } },
    });
    if (error) throw error;
    // Auto-login after signup (works if email confirmation is disabled)
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) {
      // Email confirmation required — user needs to confirm first
      throw new Error('Conta criada! Verifique seu e-mail para confirmar o acesso.');
    }
  };

  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-white font-sans">
        <div className="text-center space-y-8 animate-pulse">
          <OrktoLogo size="lg" showSlogan={true} />
          <div className="space-y-2 max-w-xs mx-auto">
            <div className="h-1 w-full bg-zinc-200 dark:bg-zinc-900 rounded-full overflow-hidden">
              <div className="h-full w-2/3 rounded-full bg-brand-orange animate-infinite-loading" style={{ backgroundColor: '#FF9F1C', width: '40%' }} />
            </div>
            <p className="text-zinc-500 text-[10px] uppercase tracking-widest font-bold">Preparando sua ORKTO...</p>
          </div>
        </div>
      </div>
    );
  }

  // PROPOSAL VIEW (/p/{slug})
  if (proposalSlug) {
    return <ClientProposalView slug={proposalSlug} />;
  }

  // PUBLIC CUSTOMER APPROVAL VIEW (?quoteId=XYZ)
  if (publicQuoteId) {
    if (publicQuoteLoading) {
      return (
        <div className="flex items-center justify-center min-h-screen bg-zinc-950 text-white font-sans">
          <div className="text-center space-y-3">
            <Clock className="w-8 h-8 text-orange-500 animate-spin mx-auto" />
            <p className="text-xs text-zinc-500 font-bold uppercase tracking-widest">Carregando Orcamento Digital...</p>
          </div>
        </div>
      );
    }

    if (!publicQuote) {
      return (
        <div className="flex flex-col items-center justify-center min-h-screen bg-zinc-950 text-white p-6 font-sans text-center">
          <AlertCircle className="w-16 h-16 text-orange-500 mb-4" style={{ color: '#FF9F1C' }} />
          <h2 className="text-2xl font-display font-extrabold">Orçamento Não Encontrado</h2>
          <p className="text-zinc-400 text-xs mt-1.5 max-w-sm leading-relaxed">Este link pode estar quebrado ou o orçamento foi deletado pelo estabelecimento.</p>
          <a href="/" className="px-5 py-2.5 text-white font-bold rounded-xl mt-6 text-xs transition-colors cursor-pointer" style={{ backgroundColor: '#FF9F1C' }}>Acessar ORKTO</a>
        </div>
      );
    }

    return (
      <>
      <div className="min-h-screen bg-zinc-950 text-zinc-50 flex flex-col justify-between py-10 px-4 sm:px-6 relative overflow-x-hidden font-sans">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(249,115,22,0.06),transparent_45%)] pointer-events-none" />

        {/* Banner with estimated reading time */}
        <div className="max-w-2xl w-full mx-auto mb-6 flex items-center justify-between px-4 py-2.5 bg-zinc-900/50 border border-zinc-900 rounded-2xl text-xs text-zinc-400">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>⏱️ Leitura: 2 min • Visualizado em tempo real</span>
          </div>
          <span className="text-[9px] uppercase tracking-wider font-extrabold text-orange-400 bg-orange-950/20 px-2 py-0.5 rounded border border-orange-500/20">Proposta Segura</span>
        </div>

        <div className="max-w-2xl w-full mx-auto bg-white text-zinc-950 border border-zinc-200/80 rounded-[32px] p-6 sm:p-8 shadow-2xl relative border-t-8" style={{ borderColor: publicQuoteUser?.quoteColor || '#FF9F1C' }}>

          <header className="flex flex-col sm:flex-row justify-between items-start gap-4 mb-8 pb-3 border-b border-zinc-100">
            <div className="space-y-3">
              {publicQuoteUser?.companyLogo && (
                <div className="h-10 max-w-[180px] flex items-center justify-start overflow-hidden">
                  <img src={publicQuoteUser.companyLogo} alt={publicQuoteUser.companyName} className="max-h-full object-contain animate-fadeIn" referrerPolicy="no-referrer" />
                </div>
              )}
              <div>
                <h1 className="text-2xl font-display font-extrabold tracking-tight uppercase text-zinc-900">{publicQuoteUser?.companyName || 'Estabelecimento Autorizado'}</h1>
                <p className="text-xs text-zinc-500 mt-1">{publicQuoteUser?.address}</p>
                <p className="text-xs text-zinc-500 font-mono font-bold mt-1">Nº da Proposta: #{publicQuote.quoteNumber}</p>
              </div>
            </div>

            <div className="text-left sm:text-right">
              {publicQuote.status === 'approved' ? (
                <span className="px-3.5 py-1.5 bg-emerald-100 text-emerald-800 rounded-lg text-xs font-bold uppercase tracking-wider border border-emerald-250">Aprovado & Assinado</span>
              ) : publicQuote.status === 'rejected' ? (
                <span className="px-3.5 py-1.5 bg-red-100 text-red-800 rounded-lg text-xs font-bold uppercase tracking-wider border border-red-250">Recusado</span>
              ) : (
                <span className="px-3.5 py-1.5 bg-orange-100 text-orange-850 rounded-lg text-xs font-bold uppercase tracking-wider border border-orange-250">Aguardando Avaliação</span>
              )}
              <p className="text-[10px] text-zinc-400 font-mono mt-2">Validade: {publicQuote.validValueDays} dias</p>
            </div>
          </header>

          {/* Client summary info */}
          <div className="p-4 bg-zinc-50 rounded-2xl text-xs sm:text-sm space-y-1 mb-6 border border-zinc-150">
            <span className="text-[9px] font-bold text-zinc-400 tracking-widest uppercase block">PROPOSTA COMERCIAL DESTINADA A:</span>
            <p className="font-extrabold text-zinc-900 text-base">{publicQuote.clientName}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-zinc-500 text-xs font-medium pt-1">
              {publicQuote.clientEmail && <span>E-mail: {publicQuote.clientEmail}</span>}
              <span>WhatsApp: {formatPhone(publicQuote.clientPhone)}</span>
              {publicQuote.clientVehicleOrService && <span className="font-bold text-zinc-700 bg-zinc-200 px-1.5 rounded">{publicQuote.clientVehicleOrService}</span>}
            </div>
          </div>

          {/* Timeline of events (Public tracking) */}
          <div className="mb-6 bg-zinc-50/50 p-4 rounded-xl border border-zinc-100">
            <span className="text-[9px] font-bold text-zinc-400 tracking-widest uppercase block mb-3">HISTÓRICO DE INTERAÇÕES</span>
            <div className="space-y-2.5">
              <div className="flex items-center gap-2.5 text-xs">
                <div className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span className="text-zinc-500 font-medium">Proposta emitida por {publicQuoteUser?.companyName || 'Orkto Partner'}</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs">
                <div className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span className="text-zinc-500 font-medium">Visualizada em ambiente seguro pelo cliente ({publicQuote.clientName})</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs">
                <div className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span className="text-zinc-500 font-medium">Leitura e avaliação ativa do escopo técnico</span>
              </div>
              {publicQuote.status === 'approved' && (
                <div className="flex items-center gap-2.5 text-xs">
                  <div className="w-2 h-2 rounded-full bg-[#FF9F1C] animate-pulse shrink-0" />
                  <span className="text-orange-600 font-extrabold uppercase">Aceite comercial digital assinado por: {approverName || publicQuote.clientName}</span>
                </div>
              )}
            </div>
          </div>

          {/* Table List of items */}
          <div className="space-y-4 mb-8">
            <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest border-b pb-1">Descritivo de Serviços & Itens</h3>
            <div className="divide-y divide-zinc-100">
              {publicQuote.items.map((item, index) => {
                const itemSub = item.quantity * item.unitPrice;
                const itemDisc = itemSub * (item.discount / 100);
                const itemTotal = itemSub - itemDisc;

                return (
                  <div key={item.id || index} className="py-3 flex justify-between gap-4 text-xs sm:text-sm leading-tight">
                    <div>
                      <p className="font-bold text-zinc-900">{item.name}</p>
                      {item.description && <p className="text-xs text-zinc-500 mt-1 leading-relaxed whitespace-pre-line">{item.description}</p>}
                      <div className="flex items-center gap-2 mt-1.5 text-[10px] text-zinc-400 font-semibold font-mono">
                        <span>{item.quantity}un x {formatBRL(item.unitPrice)}</span>
                        {item.discount > 0 && <span className="font-bold text-emerald-600">-{item.discount}% desc.</span>}
                      </div>
                    </div>
                    <span className="font-mono text-zinc-900 font-bold whitespace-nowrap align-bottom text-sm">{formatBRL(itemTotal)}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Observations and terms */}
          {publicQuote.notes && (
            <div className="p-4 bg-orange-50 rounded-2xl border border-orange-100/50 text-xs text-zinc-650 leading-relaxed mb-6">
              <p className="font-bold text-zinc-700 mb-1 leading-none">Observações Estratégicas:</p>
              {publicQuote.notes}
            </div>
          )}

          {/* Payment Terms */}
          {publicQuote.paymentInstructions && (
            <div className="p-4 bg-zinc-50 rounded-2xl border border-zinc-150 text-xs text-zinc-500 mb-6 leading-relaxed">
              <p className="font-bold text-zinc-700 mb-1 flex items-center gap-1.5 text-zinc-800">
                <DollarSign className="w-4 h-4 text-[#FF9F1C]" />
                Instruções e Política Comercial de Parceria:
              </p>
              <p className="whitespace-pre-line font-medium mt-1">{publicQuote.paymentInstructions}</p>
            </div>
          )}

          {/* Quote Bill Sum totals */}
          <div className="border-t border-zinc-200 pt-4 space-y-1.5 text-xs mb-8">
            <div className="flex justify-between text-zinc-400 text-xs">
              <span>Soma dos Entregáveis</span>
              <span className="font-mono">{formatBRL(publicQuote.subtotal)}</span>
            </div>

            {publicQuote.discountTotal > 0 && (
              <div className="flex justify-between text-emerald-650 font-bold text-xs">
                <span>Desconto Exclusivo Concedido</span>
                <span className="font-mono">-{formatBRL(publicQuote.discountTotal)}</span>
              </div>
            )}

            {publicQuote.taxes > 0 && (
              <div className="flex justify-between text-zinc-450 text-xs">
                <span>Adicionais Técnicos / Encargos</span>
                <span className="font-mono">+{formatBRL(publicQuote.taxes)}</span>
              </div>
            )}

            <div className="flex justify-between items-center font-display font-extrabold text-lg border-t border-zinc-200 pt-3" style={{ color: publicQuoteUser?.quoteColor || '#FF9F1C' }}>
              <span>Total Estimado</span>
              <span className="font-display font-bold font-mono text-xl bg-zinc-50 border rounded-xl py-1 px-4 text-zinc-900 border-zinc-200">{formatBRL(publicQuote.total)}</span>
            </div>
          </div>

          {/* FOLLOW-UP: Friendly nudge if proposal is pending */}
          {publicQuote.status === 'pending' && (
            <div className="p-3.5 bg-orange-50/60 border border-orange-100 rounded-2xl text-xs text-orange-900 mb-6 flex items-start gap-2">
              <Sparkles className="w-4 h-4 shrink-0 text-[#FF9F1C] mt-0.5" />
              <div>
                <p className="font-bold leading-tight">Dúvidas sobre o escopo ou condições?</p>
                <p className="text-[11px] opacity-90 mt-0.5">Negoceie ou fale com nosso especialista em tempo real pelo WhatsApp com toda velocidade.</p>
                <a
                  href={`https://wa.me/${publicQuoteUser?.whatsappNumber}?text=Olá! Estou vendo a proposta de número ${publicQuote.quoteNumber} e gostaria de tirar algumas dúvidas.`}
                  target="_blank"
                  referrerPolicy="no-referrer"
                  className="inline-block mt-2 font-extrabold underline text-[11px] hover:text-[#FF9F1C]"
                >
                  Falar no WhatsApp →
                </a>
              </div>
            </div>
          )}

          {/* Client actionable approval forms */}
          {publicQuote.status === 'pending' && !acceptModalOpen && (
            <div className="mt-8 pt-6 border-t border-zinc-200 flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => setAcceptModalOpen(true)}
                className="flex-1 py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm rounded-2xl transition-all shadow-lg flex items-center justify-center gap-2 active:scale-95 cursor-pointer"
              >
                <CheckCircle className="w-5 h-5 animate-pulse" />
                Aprovar & Assinar Proposta
              </button>

              <button
                onClick={() => handlePublicStatusChange('rejected')}
                className="py-4 px-6 bg-zinc-105 hover:bg-zinc-200 text-zinc-700 font-bold text-xs rounded-2xl transition-colors active:scale-95"
              >
                Recusar Proposta
              </button>
            </div>
          )}

          {/* Interactive Aceite Digital Inline Form Panel */}
          {acceptModalOpen && publicQuote.status === 'pending' && (
            <div className="p-5 bg-zinc-50 border border-zinc-200 rounded-2xl mb-6 space-y-4 mt-6 animate-fadeIn">
              <div className="flex items-center justify-between border-b pb-2.5">
                <h4 className="text-sm font-extrabold text-zinc-900 flex items-center gap-1.5 leading-none">
                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                  Formulário de Aceite Digital Seguro
                </h4>
                <button type="button" onClick={() => setAcceptModalOpen(false)} className="text-zinc-400 hover:text-zinc-650 text-xs font-bold">Voltar</button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[10px] uppercase tracking-wider font-extrabold text-zinc-400 mb-1">Nome Completo do Aprovador *</label>
                  <input
                    type="text"
                    value={approverName}
                    onChange={(e) => setApproverName(e.target.value)}
                    placeholder="Seu nome oficial para assinatura"
                    className="w-full px-3.5 py-2.5 bg-white border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/20 text-zinc-900"
                    required
                  />
                </div>

                <label className="flex items-start gap-2.5 text-[11px] text-zinc-650 font-semibold select-none cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptTermsCheckbox}
                    onChange={(e) => setAcceptTermsCheckbox(e.target.checked)}
                    className="mt-0.5 text-emerald-600 focus:ring-emerald-500 rounded border-zinc-300"
                  />
                  <span>Declaro que li e estou de acordo com o escopo técnico, valores e condições estabelecidas na proposta.</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    if (!approverName.trim()) {
                      showToast('Por favor, informe seu nome completo para assinar.', 'error');
                      return;
                    }
                    if (!acceptTermsCheckbox) {
                      showToast('Marque a caixa de declaração para aprovar.', 'error');
                      return;
                    }
                    handlePublicStatusChange('approved');
                    setAcceptModalOpen(false);
                    setShowPixDetails(true);
                    setPixLoading(true);
                    setPixError('');
                    fetch(`/api/quote/${publicQuote?.id}/pix`, { method: 'POST' })
                      .then(r => r.json())
                      .then(data => {
                        if (data.success && data.pix) {
                          setPixData({ qrCode: data.pix.qrCode, key: data.pix.key, paymentId: data.paymentId });
                        } else {
                          setPixError('Não foi possível gerar PIX. Entre em contato.');
                        }
                      })
                      .catch(() => setPixError('Erro ao gerar PIX'))
                      .finally(() => setPixLoading(false));
                  }}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs uppercase tracking-widest rounded-xl transition-all"
                >
                  Confirmar Assinatura & Aprovar Proposta
                </button>
              </div>
            </div>
          )}

          {/* PIX PAYMENT FLOW PANEL — REAL */}
          {publicQuote.status === 'approved' && !isPixPaid && (
            <div className="p-5 mt-6 bg-orange-500/5 border border-orange-500/15 rounded-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-orange-500/10 pb-2">
                <h4 className="text-xs font-black text-orange-600 flex items-center gap-1.5 leading-none">
                  <DollarSign className="w-4 h-4 text-[#FF9F1C] animate-pulse" />
                  Pagamento via Pix
                </h4>
                <span className="text-[8px] uppercase tracking-wider font-extrabold bg-[#FF9F1C]/15 text-[#FF9F1C] px-2 py-0.5 rounded">Seguro Asaas</span>
              </div>

              {pixLoading ? (
                <div className="flex items-center justify-center py-8 text-zinc-400 text-xs gap-2">
                  <div className="w-4 h-4 border-2 border-zinc-600 border-t-[#FF9F1C] rounded-full animate-spin" />
                  Gerando cobrança PIX...
                </div>
              ) : pixError ? (
                <div className="text-center py-4">
                  <p className="text-xs text-red-400">{pixError}</p>
                </div>
              ) : pixData ? (
                <>
                  <div className="flex flex-col sm:flex-row items-center gap-4 bg-zinc-900 p-4 rounded-xl text-white">
                    {pixData.qrCode ? (
                      <div className="w-32 h-32 bg-white p-2 rounded-lg flex items-center justify-center shrink-0">
                        <img src={`data:image/png;base64,${pixData.qrCode}`} alt="PIX QR Code" className="w-full h-full object-contain" />
                      </div>
                    ) : (
                      <div className="w-20 h-20 bg-zinc-800 rounded-lg flex items-center justify-center text-2xl">💳</div>
                    )}
                    <div className="flex-1 min-w-0 space-y-2 text-xs text-zinc-300">
                      <p className="font-extrabold text-white">Pix Copia e Cola:</p>
                      <p
                        onClick={() => { navigator.clipboard?.writeText(pixData.key || ''); showToast('Chave PIX copiada!', 'success'); }}
                        className="font-mono bg-zinc-950 p-2 border border-zinc-800 rounded text-[9px] break-all select-all text-[#FF9F1C] cursor-pointer hover:border-[#FF9F1C]/50"
                      >
                        {pixData.key || 'Indisponível'}
                      </p>
                      <p className="text-[10px] text-zinc-400">Valor: <span className="font-bold text-white">{formatBRL(publicQuote.total)}</span></p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={() => setIsPixPaid(true)}
                      className="flex-1 py-2.5 bg-[#FF9F1C] hover:bg-orange-500 text-black font-extrabold text-xs uppercase tracking-wider rounded-xl transition-all"
                    >
                      Já Paguei — Confirmar
                    </button>
                  </div>
                </>
              ) : (
                <div className="text-center py-4">
                  <p className="text-xs text-zinc-400">Clique em "Gerar PIX" para pagar</p>
                  <button
                    type="button"
                    onClick={() => {
                      setPixLoading(true);
                      setPixError('');
                      fetch(`/api/quote/${publicQuote?.id}/pix`, { method: 'POST' })
                        .then(r => r.json())
                        .then(data => {
                          if (data.success && data.pix) {
                            setPixData({ qrCode: data.pix.qrCode, key: data.pix.key, paymentId: data.paymentId });
                          } else {
                            setPixError('Não foi possível gerar PIX');
                          }
                        })
                        .catch(() => setPixError('Erro ao gerar PIX'))
                        .finally(() => setPixLoading(false));
                    }}
                    className="mt-3 px-6 py-2.5 bg-[#FF9F1C] text-black font-extrabold text-xs rounded-xl transition-all"
                  >
                    Gerar PIX
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Success screen card feedback */}
          {(publicQuote.status === 'approved' && isPixPaid) && (
            <div className="mt-8 p-5 bg-emerald-50 border border-emerald-100 rounded-3xl text-center space-y-1.5">
              <div className="w-12 h-12 rounded-full bg-emerald-150 text-emerald-650 flex items-center justify-center mx-auto mb-2">
                <HeartHandshake className="w-6 h-6 text-emerald-600 animate-pulse" />
              </div>
              <p className="text-base font-extrabold text-zinc-900 leading-none">Transação Confirmada!</p>
              <p className="text-xs text-zinc-500">Seu sinal e aceite digital foram registrados com sucesso no pipeline comercial do parceiro.</p>
            </div>
          )}

          {/* Success screen without Pix yet but already approved */}
          {publicQuote.status === 'approved' && !isPixPaid && (
            <div className="mt-8 p-5 bg-emerald-50 border border-emerald-100 rounded-3xl text-center space-y-1">
              <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-2">
                <CheckCircle className="w-5 h-5 text-emerald-500 animate-bounce" />
              </div>
              <p className="text-sm font-bold text-zinc-850">Proposta Comercial Aprovada!</p>
              <p className="text-[10px] text-zinc-400">Excelente! O aceite digital foi assinado por: <span className="font-bold text-zinc-900">{approverName || publicQuote.clientName}</span>. Efetue o pagamento do sinal acima via Pix para iniciar imediatamente.</p>
            </div>
          )}

          {/* Reject screen card feedback */}
          {publicQuote.status === 'rejected' && (
            <div className="mt-8 p-5 bg-red-50 border border-red-100 rounded-3xl text-center space-y-1">
              <div className="w-10 h-10 rounded-full bg-red-150 text-red-650 flex items-center justify-center mx-auto mb-2">
                <XCircle className="w-5 h-5 text-red-500" />
              </div>
              <p className="text-sm font-bold text-zinc-900">Proposta Recusada.</p>
              <p className="text-xs text-zinc-500">A equipe da empresa parceira já foi notificada para ajustar o escopo ou condições gerais.</p>
            </div>
          )}
        </div>

        <div className="mt-10 text-center text-zinc-500 text-xs font-semibold uppercase tracking-wider leading-none">
          ORKTO — Aceleração Comercial Inteligente.
        </div>
      </div>
      {toast && (
        <div className="fixed bottom-6 right-6 z-[200] bg-zinc-900 text-white px-5 py-3 rounded-2xl border border-zinc-800 shadow-2xl text-sm font-bold max-w-xs flex items-center gap-2">
          {toast.type === 'error' ? <AlertCircle className="w-4 h-4 text-red-400 shrink-0" /> : <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />}
          {toast.message}
        </div>
      )}
    </>
    );
  }

  // LANDING PAGE ROUTE
  if (demoView && !user) {
    return <Suspense fallback={<PageFallback />}><DemoExperience initialView={demoView} onClose={() => setDemoView(null)} onStart={() => { setDemoView(null); setCurrentView('auth'); }} /></Suspense>;
  }

  if (currentView === 'landing' && !user) {
    return (
      <LandingPage
        onStartClick={() => setCurrentView('auth')}
        onDemoClick={() => setDemoView('proposal')}
      />
    );
  }

  // EXPLICIT AUTH LOGIN ROUTE
  if (currentView === 'auth' && !user) {
    return (
      <>
      <Suspense fallback={<PageFallback />}>
        <Auth
          onSignInSuccess={handleSignInSuccess}
          onSignUp={handleSignUp}
          onDemoLogin={handleDemoSignInSuccess}
          onAuthenticate={handleAuthenticate}
          isLoading={false}
        />
      </Suspense>
      {toast && (
        <div className="fixed bottom-6 right-6 z-[200] bg-zinc-900 text-white px-5 py-3 rounded-2xl border border-zinc-800 shadow-2xl text-sm font-bold max-w-xs flex items-center gap-2">
          {toast.type === 'error' ? <AlertCircle className="w-4 h-4 text-red-400 shrink-0" /> : <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />}
          {toast.message}
        </div>
      )}
      </>
    );
  }

  // AUTHENTICATED MANAGER PANEL OR ONBOARDING IF INCOMPLETE
  return (
    <>
    <div className="flex h-screen bg-zinc-50 dark:bg-zinc-950 font-sans selection:bg-orange-100 selection:text-orange-950 relative overflow-hidden transition-all duration-300">

      {/* Onboarding Assistant Overlay modal */}
      <AnimatePresence>
        {user && userProfile && !userProfile.onboardingCompleted && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 overflow-y-auto">
            <div className="absolute inset-0 bg-zinc-950/90 backdrop-blur-md" />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 30 }}
              className="relative w-full max-w-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-6 sm:p-8 shadow-2xl overflow-hidden outline-none text-zinc-950 dark:text-white my-8"
            >
              <div className="absolute top-0 left-0 right-0 h-2" style={{ backgroundColor: onboardQuoteColor }} />

              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white shadow-lg shrink-0" style={{ backgroundColor: onboardQuoteColor }}>
                    <Zap className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-display font-extrabold tracking-tight">Onboarding Inteligente</h2>
                    <p className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Passo {onboardStep} de 3</p>
                  </div>
                </div>
                <div className="flex gap-1">
                  <span className={`w-6 h-1.5 rounded-full transition-all ${onboardStep === 1 ? 'bg-orange-500' : 'bg-zinc-200 dark:bg-zinc-800'}`} />
                  <span className={`w-6 h-1.5 rounded-full transition-all ${onboardStep === 2 ? 'bg-orange-500' : 'bg-zinc-200 dark:bg-zinc-800'}`} />
                  <span className={`w-6 h-1.5 rounded-full transition-all ${onboardStep === 3 ? 'bg-orange-500' : 'bg-zinc-200 dark:bg-zinc-800'}`} />
                </div>
              </div>

              {onboardStep === 1 ? (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-md font-bold text-zinc-800 dark:text-zinc-200">Vamos preparar sua primeira proposta</h3>
                    <p className="text-xs text-zinc-500 mb-4">Só precisamos do essencial. Você pode completar os demais dados depois nas configurações.</p>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Nome do Estabelecimento / Empresa *</label>
                      <input
                        type="text"
                        value={onboardBusinessName}
                        onChange={(e) => {
                          setOnboardBusinessName(e.target.value);
                          if (!onboardBrandName) setOnboardBrandName(e.target.value);
                        }}
                        placeholder="Ex: Roberto Mecânica Autocenter"
                        className="w-full px-4 py-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-1 focus:ring-orange-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">CNPJ ou CPF (opcional)</label>
                      <input
                        type="text"
                        value={onboardTaxID}
                        onChange={(e) => setOnboardTaxID(e.target.value)}
                        placeholder="Ex: 00.000.000/0001-00"
                        className="w-full px-4 py-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-1 focus:ring-orange-500"
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">WhatsApp / Celular *</label>
                        <input
                          type="text"
                          value={onboardPhone}
                          onChange={(e) => setOnboardPhone(e.target.value)}
                          placeholder="Ex: 11987654321"
                          className="w-full px-4 py-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none"
                          required
                        />
                      </div>
                      <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Cidade e endereço (opcional)</label>
                        <input
                          type="text"
                          value={onboardAddress}
                          onChange={(e) => setOnboardAddress(e.target.value)}
                          placeholder="Ex: Av. Paulista, 1000, SP"
                          className="w-full px-4 py-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Pix padrão para recebimento (CNPJ / Celular)</label>
                      <textarea
                        rows={2}
                        value={onboardPix}
                        onChange={(e) => setOnboardPix(e.target.value)}
                        placeholder="Ex: Pix CNPJ: 12.345.678/0001-90&#10;Banco Cora - Favorecido: Roberto"
                        className="w-full px-4 py-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="pt-4">
                    <button
                      type="button"
                      onClick={() => {
                        if (!onboardBusinessName.trim() || !onboardPhone.trim()) {
                          showToast("Preencha o nome do negócio e o WhatsApp para prosseguir.", 'error');
                          return;
                        }
                        setOnboardStep(2);
                      }}
                      className="w-full py-3.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-orange-500 dark:hover:bg-orange-600 font-extrabold text-sm rounded-xl shadow-lg transition-all flex justify-center items-center gap-2 active:scale-95"
                    >
                      Avançar para Estilo & Tom
                      <Sparkles className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : onboardStep === 2 ? (
                <form onSubmit={handleOnboardSubmit} className="space-y-4">
                  <div>
                    <h3 className="text-md font-bold text-zinc-800 dark:text-zinc-200">Personalização de estilo e comunicação</h3>
                    <p className="text-xs text-zinc-500 mb-4">Selecione sua profissão e o tom de preferência. O ORKTO aplicará modelos locais de texto para adaptar suas propostas.</p>
                  </div>

                  <div className="space-y-3.5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Sua Profissão / Atuação *</label>
                        <select
                          value={onboardProfession}
                          onChange={(e) => setOnboardProfession(e.target.value)}
                          className="w-full px-3 py-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none"
                          required
                        >
                          <option value="Oficina">🛞 Oficina Mecânica</option>
                          <option value="Serviços Gerais">Serviços Gerais</option>
                          <option value="Advogado">Advogado</option>
                          <option value="Arquiteto">Arquiteto</option>
                          <option value="Consultor">Consultor</option>
                          <option value="Designer">Designer</option>
                          <option value="Eletricista">Eletricista</option>
                          <option value="Manutenção">Manutenção</option>
                          <option value="Marcenaria">Marcenaria</option>
                          <option value="Construção">Construção & Reformas</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Tom de voz do orçamento *</label>
                        <select
                          value={onboardBrandTone}
                          onChange={(e) => setOnboardBrandTone(e.target.value as any)}
                          className="w-full px-3 py-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none"
                          required
                        >
                          <option value="comercial">Comercial (Foco em Vendas e Benefícios)</option>
                          <option value="técnico">Técnico (Foco em Especificações e Garantias)</option>
                          <option value="formal">Formal (Foco em Profissionalismo e Credibilidade)</option>
                          <option value="criativo">Criativo (Foco em Exclusividade e Ideias)</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Nome Fantasia da Marca / Slogan (Exibido acima)</label>
                      <input
                        type="text"
                        value={onboardBrandName}
                        onChange={(e) => setOnboardBrandName(e.target.value)}
                        placeholder="Ex: Orkto Design Studio"
                        className="w-full px-4 py-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-2">Paleta de Cores Preferida (Tema do Orçamento Digital)</label>
                      <div className="flex flex-wrap gap-2.5 pb-1">
                        {[
                          { name: 'Ouro Real', hex: '#f59e0b', bgClass: 'bg-[#f59e0b]' },
                          { name: 'Orkto Orange', hex: '#ff9f1c', bgClass: 'bg-[#ff9f1c]' },
                          { name: 'Azul Premium', hex: '#3b82f6', bgClass: 'bg-[#3b82f6]' },
                          { name: 'Esmeralda Pix', hex: '#10b981', bgClass: 'bg-[#10b981]' },
                          { name: 'Dark Charcoal', hex: '#1f2937', bgClass: 'bg-[#1f2937]' },
                          { name: 'Vermelho Esportivo', hex: '#ef4444', bgClass: 'bg-[#ef4444]' }
                        ].map((color) => (
                          <button
                            key={color.hex}
                            type="button"
                            onClick={() => setOnboardQuoteColor(color.hex)}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-bold transition-all ${onboardQuoteColor === color.hex ? 'border-zinc-900 dark:border-white ring-2 ring-orange-500/30' : 'border-zinc-100 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-950'}`}
                          >
                            <span className={`w-3.5 h-3.5 rounded-full ${color.bgClass} inline-block shrink-0`} />
                            <span>{color.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 flex gap-3">
                    <button
                      type="button"
                      onClick={() => setOnboardStep(1)}
                      className="px-4 py-3 bg-zinc-150 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-750 text-zinc-700 dark:text-zinc-200 text-xs font-extrabold rounded-xl transition-all"
                    >
                      Voltar
                    </button>
                    <button
                      type="submit"
                      disabled={onboardSubmitting}
                      className="flex-1 py-3.5 bg-emerald-600 hover:bg-emerald-700 font-extrabold text-sm text-white rounded-xl shadow-lg transition-all flex justify-center items-center gap-2 active:scale-95 disabled:opacity-50"
                    >
                      {onboardSubmitting ? 'Salvando...' : 'Salvar e Criar Primeiro Orçamento →'}
                      <CheckCircle className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              ) : (
                /* Step 3 — Quick first quote */
                <div className="space-y-4">
                  <div>
                    <h3 className="text-md font-bold text-zinc-800 dark:text-zinc-200">Criar Primeiro Orçamento</h3>
                    <p className="text-xs text-zinc-500 mb-4">Preencha abaixo e envie o primeiro orçamento para um cliente real.</p>
                  </div>

                  {oqDone ? (
                    <div className="text-center py-8 space-y-3">
                      <div className="w-14 h-14 rounded-full bg-emerald-500/10 flex items-center justify-center mx-auto">
                        <CheckCircle className="w-7 h-7 text-emerald-500" />
                      </div>
                      <p className="font-bold text-white">Primeiro orçamento criado com sucesso!</p>
                      <p className="text-xs text-zinc-400">Agora você já pode gerenciar seus orçamentos no painel.</p>
                      <button
                        onClick={async (e) => {
                          setOnboardSubmitting(false);
                          setUserProfile(prev => prev ? { ...prev, onboardingCompleted: true } : null);
                        }}
                        className="px-6 py-3 bg-[#FF9F1C] text-black font-extrabold text-sm rounded-xl shadow-lg transition-all cursor-pointer"
                      >
                        Ir para o Painel →
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Nome do Cliente *</label>
                          <input type="text" value={oqClientName} onChange={e => setOqClientName(e.target.value)} placeholder="Ex: João Silva" className="w-full px-4 py-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-1 focus:ring-orange-500" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">WhatsApp *</label>
                          <input type="text" value={oqClientPhone} onChange={e => setOqClientPhone(e.target.value)} placeholder="Ex: 11999998888" className="w-full px-4 py-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-1 focus:ring-orange-500" />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Serviço *</label>
                        <input type="text" value={oqService} onChange={e => setOqService(e.target.value)} placeholder="Ex: Pintura de 3 cômodos" className="w-full px-4 py-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-1 focus:ring-orange-500" />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Valor (R$) *</label>
                        <input type="number" value={oqValue} onChange={e => setOqValue(e.target.value)} placeholder="Ex: 1200" className="w-full px-4 py-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-1 focus:ring-orange-500" />
                      </div>
                      <button
                        onClick={async () => {
                          if (!oqClientName.trim() || !oqClientPhone.trim() || !oqService.trim() || !oqValue.trim()) {
                            showToast('Preencha todos os campos', 'error');
                            return;
                          }
                          setOqCreating(true);
                          try {
                            const quoteData = {
                              clientName: oqClientName,
                              clientPhone: oqClientPhone,
                              items: [{ id: crypto.randomUUID(), name: oqService, description: '', quantity: 1, unitPrice: Number(oqValue), discount: 0 }],
                              subtotal: Number(oqValue),
                              total: Number(oqValue),
                              status: 'draft',
                            };
                            const token = (await supabase.auth.getSession()).data.session?.access_token;
                            const res = await fetch('/api/quotes', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json', ...(token ? { 'Authorization': `Bearer ${token}` } : {}) },
                              body: JSON.stringify(quoteData),
                            });
                            if (res.ok) {
                              setOqDone(true);
                            } else {
                              showToast('Erro ao criar orçamento', 'error');
                            }
                          } catch (err) {
                            showToast('Erro ao criar orçamento', 'error');
                          } finally {
                            setOqCreating(false);
                          }
                        }}
                        disabled={oqCreating}
                        className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 font-extrabold text-sm text-white rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {oqCreating ? 'Criando...' : 'Criar Primeiro Orçamento 🚀'}
                      </button>
                      <button
                        onClick={() => setOnboardStep(2)}
                        className="w-full py-2 text-xs text-zinc-400 hover:text-white font-bold transition-colors cursor-pointer"
                      >
                        ← Voltar
                      </button>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Toggle drawer mobile overlay */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 bg-zinc-950/60 backdrop-blur-sm z-40 lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* Primary Sidebar Rail (desktop only) */}
      <aside className={`
        hidden lg:static lg:flex inset-y-0 left-0 ${isSidebarCollapsed ? 'w-20' : 'w-68'} bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white flex-col z-50 lg:z-10 border-r border-zinc-200 dark:border-zinc-900/80 transition-[width] duration-200
      `}>
        <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none opacity-5">
          <div className="absolute -top-24 -left-24 w-60 h-60 bg-orange-500 rounded-full blur-[100px]" />
        </div>

        <div className={`${isSidebarCollapsed ? 'p-4' : 'p-6'} relative z-10 shrink-0 transition-[padding] duration-200`}>
          <div className={`flex items-center mb-8 ${isSidebarCollapsed ? 'flex-col gap-3' : 'justify-between'}`}>
            <div className="flex items-center gap-2 cursor-pointer" onClick={() => { setCurrentView('dashboard'); setSelectedQuoteId(null); }}>
              <OrktoLogo size="sm" showSlogan={false} onlyO={true} />
            </div>

            <button
              type="button"
              onClick={() => setIsSidebarCollapsed(value => !value)}
              className="hidden lg:flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-900 dark:hover:text-white"
              aria-label={isSidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
              title={isSidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
            >
              {isSidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          </div>

          <nav className={`space-y-1.5 text-xs sm:text-sm font-bold ${isSidebarCollapsed ? '[&_button]:justify-center [&_button]:px-0 [&_button>span:last-child]:hidden' : ''}`}>
            {!isSidebarCollapsed && <p className="px-4 pb-2 text-[9px] font-bold uppercase tracking-[0.2em] text-zinc-400 dark:text-zinc-600">Operação</p>}
            <button
              onClick={() => { setCurrentView('dashboard'); setSelectedQuoteId(null); setIsSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${currentView === 'dashboard' && !selectedQuoteId ? 'bg-orange-500 text-white shadow-xl shadow-orange-500/10' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900/60 dark:hover:text-white'}`}
            >
              <Home className="w-5 h-5" />
              <span>Painel</span>
            </button>

            <button
              onClick={() => { setCurrentView('quotes'); setSelectedQuoteId(null); setIsSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${currentView === 'quotes' ? 'bg-orange-500 text-white shadow-xl shadow-orange-500/10' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900/30 dark:hover:text-white'}`}
            >
              <FileText className="w-5 h-5" />
              <span>Orçamentos</span>
            </button>

            <button
              onClick={() => { setCurrentView('clients'); setSelectedQuoteId(null); setIsSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${currentView === 'clients' ? 'bg-orange-500 text-white shadow-xl shadow-orange-500/10' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900/30 dark:hover:text-white'}`}
            >
              <Users className="w-5 h-5" />
              <span>Clientes</span>
            </button>

            <button
              onClick={() => { setCurrentView('services'); setSelectedQuoteId(null); setIsSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${currentView === 'services' ? 'bg-orange-500 text-white shadow-xl shadow-orange-500/10' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900/40 dark:hover:text-white'}`}
            >
              <Briefcase className="w-5 h-5" />
              <span>Catálogo</span>
            </button>

            <button
                          onClick={() => { setCurrentView('analytics'); setSelectedQuoteId(null); setIsSidebarOpen(false); }}
                          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${currentView === 'analytics' ? 'bg-orange-500 text-white shadow-xl shadow-orange-500/10' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900/40 dark:hover:text-white'}`}
                        >
                          <BarChart3 className="w-5 h-5" />
                          <span>Analytics</span>
                        </button>

                        <button
                          onClick={() => { setCurrentView('conversations'); setSelectedQuoteId(null); setIsSidebarOpen(false); }}
                          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${currentView === 'conversations' ? 'bg-orange-500 text-white shadow-xl shadow-orange-500/10' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900/40 dark:hover:text-white'}`}
                        >
                          <WiaMark size={24} className="h-6 w-6 rounded-md" />
                          <span>WIA</span>
                        </button>

                        <button
                          onClick={() => { setCurrentView('inbox'); setSelectedQuoteId(null); setIsSidebarOpen(false); }}
                          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${currentView === 'inbox' ? 'bg-orange-500 text-white shadow-xl shadow-orange-500/10' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900/40 dark:hover:text-white'}`}
                        >
                          <MessageSquare className="w-5 h-5" />
                          <span>Conversas</span>
                          {inbox.pendingApprovalCount > 0 && (
                            <span
                              className="ml-auto min-w-5 rounded-full bg-[#FF9F1C] px-1.5 py-0.5 text-center text-[10px] font-extrabold text-black"
                              aria-label={`${inbox.pendingApprovalCount} aprovações pendentes`}
                            >
                              {inbox.pendingApprovalCount}
                            </span>
                          )}
                        </button>

                        {!isSidebarCollapsed && <p className="px-4 pb-2 pt-4 text-[9px] font-bold uppercase tracking-[0.2em] text-zinc-400 dark:text-zinc-600">Ferramentas</p>}

                        <button
                          onClick={() => { setCurrentView('settings'); setSelectedQuoteId(null); setIsSidebarOpen(false); }}
                          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${currentView === 'settings' ? 'bg-orange-500 text-white shadow-xl' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900/40 dark:hover:text-white'}`}
                        >
              <SettingsIcon className="w-5 h-5" />
              <span>Config. da Empresa</span>
            </button>

            <button
              onClick={() => { setCurrentView('billing'); setSelectedQuoteId(null); setIsSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${currentView === 'billing' ? 'bg-[#FF9F1C] text-black shadow-xl font-extrabold' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900/40 dark:hover:text-white'}`}
            >
              <CreditCard className="w-5 h-5 shrink-0" />
              <span>Pagar Orkto (Planos)</span>
            </button>
          </nav>
        </div>

        {/* User identification settings bottom bar */}
        <div className={`${isSidebarCollapsed ? 'p-3' : 'p-5'} mt-auto relative z-10 shrink-0 border-t border-zinc-200 dark:border-zinc-900`}>
          {/* Custom Theme Switcher Card */}
          <div className={`mb-4 bg-zinc-50 dark:bg-zinc-900/40 border border-zinc-200 dark:border-zinc-900 rounded-2xl flex items-center ${isSidebarCollapsed ? 'justify-center p-1.5' : 'justify-between px-3 py-2.5'}`}>
            {!isSidebarCollapsed && <span className="text-[10px] font-extrabold text-zinc-400 uppercase tracking-wider">Aparência</span>}
            <div className="flex bg-white dark:bg-zinc-950 p-1 rounded-xl border border-zinc-200 dark:border-zinc-900">
              <button
                type="button"
                onClick={() => setDarkMode(false)}
                className={`p-1.5 rounded-lg transition-all cursor-pointer ${isSidebarCollapsed && !darkMode ? 'hidden' : ''} ${!darkMode ? 'bg-orange-500 text-zinc-950 shadow-md scale-105' : 'text-zinc-500 hover:text-zinc-300'}`}
                title="Modo Claro"
              >
                <Sun className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDarkMode(true)}
                className={`p-1.5 rounded-lg transition-all cursor-pointer ${isSidebarCollapsed && darkMode ? 'hidden' : ''} ${darkMode ? 'bg-orange-500 text-zinc-950 shadow-md scale-105' : 'text-zinc-500 hover:text-zinc-300'}`}
                title="Modo Escuro"
              >
                <Moon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className={`${isSidebarCollapsed ? 'p-2 justify-center' : 'p-3'} bg-zinc-50 dark:bg-zinc-900/50 rounded-2xl flex items-center gap-2.5 mb-4 border border-zinc-200 dark:border-zinc-900/50 hover:border-zinc-300 dark:hover:border-zinc-800 transition-all duration-300`}>
            <div className="w-8 h-8 rounded-lg bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-xs font-bold text-orange-400 font-mono">OK</div>
            {!isSidebarCollapsed && <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-zinc-900 dark:text-white truncate">{userProfile?.companyName || 'Dono do Negócio'}</p>
              <p className="text-[9px] text-zinc-500 truncate font-mono">Autenticado</p>
            </div>}
          </div>

          <button
              onClick={() => { supabase.auth.signOut(); setUser(null); setUserProfile(null); setCurrentView('landing'); }}
            className="w-full py-3 bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 hover:border-red-500/40 text-red-400 hover:text-red-300 rounded-xl transition-all font-black text-xs flex items-center justify-center gap-2 shadow-sm shadow-red-950/20 active:scale-95 cursor-pointer"
          >
            <LogOutIcon className="w-4 h-4" />
            {!isSidebarCollapsed && 'Sair da Conta (Logout)'}
          </button>
        </div>
      </aside>

      {/* Main Content Workspace viewport */}
      <main className="relative flex-1 min-w-0 overflow-x-hidden overflow-y-auto w-full">
        {/* Mobile top structural Navigation */}
        <div className="lg:hidden flex items-center justify-between p-4 bg-white dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-900 sticky top-0 z-30 text-zinc-900 dark:text-white">
          <div className="flex items-center gap-2">
            <OrktoLogo size="sm" showSlogan={false} onlyO={true} />
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setDarkMode(!darkMode)}
              className="p-2 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-900 rounded-xl transition-all cursor-pointer"
              title="Alternar Aparência"
            >
              {darkMode ? <Sun className="w-5 h-5 shrink-0" /> : <Moon className="w-5 h-5 shrink-0" />}
            </button>

            {/* Highly visible Logout Button directly on mobile header */}
            <button
            onClick={() => { supabase.auth.signOut(); setUser(null); setUserProfile(null); setCurrentView('landing'); }}
              className="px-2.5 py-1.5 bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 rounded-lg transition-all font-extrabold text-[10px] flex items-center gap-1.5 cursor-pointer active:scale-95"
              title="Sair da Conta"
            >
              <LogOutIcon className="w-3.5 h-3.5 shrink-0" />
              Sair
            </button>

            <button
              onClick={() => setIsSidebarOpen(open => !open)}
              aria-expanded={isSidebarOpen}
              aria-label={isSidebarOpen ? 'Fechar menu' : 'Abrir menu'}
              className="p-1.5 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-900/60 rounded-lg"
            >
              <Menu className="w-6 h-6 shrink-0" />
            </button>
          </div>
        </div>

        {/* Router Render with beautiful transitions */}
        <div className="relative w-full min-w-0 pb-28 lg:pb-0">
          <AnimatePresence mode="wait">
            {currentView === 'dashboard' && !selectedQuoteId && (
              <motion.div
                key="dash"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
              >
                <Suspense fallback={<PageFallback />}>
                <Dashboard
                  userProfile={userProfile}
                  darkMode={darkMode}
                  quotes={quotes}
                  clients={clients}
                  onSelectQuote={(quoteId) => {
                    setSelectedQuoteId(quoteId);
                    setCurrentView('quote_detail');
                  }}
                  onCreateQuoteClick={() => setCurrentView('create_quote')}
                  onLoadMocksClick={handleLoadAppMocks}
                  onNavigateToTab={(view) => {
                    setSelectedQuoteId(null);
                    setCurrentView(view);
                  }}
                />
                </Suspense>
              </motion.div>
            )}

            {currentView === 'quotes' && (
              <motion.div
                key="quotesList"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
              >
                <Suspense fallback={<PageFallback />}>
                <QuotesPage
                  quotes={quotes}
                  clients={clients}
                  userProfile={userProfile}
                  onSelectQuote={(quoteId) => {
                    setSelectedQuoteId(quoteId);
                    setCurrentView('quote_detail');
                  }}
                  onCreateQuoteClick={() => {
                    setDuplicateQuoteSource(null);
                    setEditQuoteSource(null);
                    setCurrentView('create_quote');
                  }}
                  onDuplicateQuote={(quote) => {
                    setDuplicateQuoteSource(quote);
                    setCurrentView('create_quote');
                  }}
                  onEditQuote={(quote) => {
                    setEditQuoteSource(quote);
                    setCurrentView('create_quote');
                  }}
                   onDeleteQuote={async (quoteId) => { await deleteQuoteRemote(quoteId); }}
                />
                </Suspense>
              </motion.div>
            )}

            {currentView === 'create_quote' && (
              <motion.div
                key="createQuote"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
              >
                <Suspense fallback={<PageFallback />}>
                <CreateQuote
                  userProfile={userProfile}
                  savedClients={clients}
                  savedServices={services}
                  duplicateQuoteSource={duplicateQuoteSource}
                  editQuoteSource={editQuoteSource}
                    onQuoteCreated={async (q) => {
                      const token = (await supabase.auth.getSession()).data.session?.access_token;
                      const authHeaders: Record<string, string> = { 'Content-Type': 'application/json', ...(token ? { 'Authorization': `Bearer ${token}` } : {}) };
                      if (editQuoteSource) {
                        const response = await fetch('/api/quotes/' + editQuoteSource.id, { method: 'PUT', headers: authHeaders, body: JSON.stringify(q) });
                        const result = await response.json();
                        if (!response.ok) throw new Error(result.error || 'Não foi possível atualizar o orçamento.');
                        const persistedQuote = mapApiQuote(result);
                        setQuotes(current => current.map(item => item.id === editQuoteSource.id ? persistedQuote : item));
                        setDuplicateQuoteSource(null);
                        setEditQuoteSource(null);
                        setSelectedQuoteId(persistedQuote.id);
                        setCurrentView('quote_detail');
                        return persistedQuote;
                      } else {
                        const response = await fetch('/api/quotes', { method: 'POST', headers: authHeaders, body: JSON.stringify(q) });
                        const result = await response.json();
                        if (!response.ok) throw new Error(result.error || 'Não foi possível salvar o orçamento.');
                        const persistedQuote = mapApiQuote(result);
                        setQuotes(current => [persistedQuote, ...current]);
                        setDuplicateQuoteSource(null);
                        setEditQuoteSource(null);
                        setSelectedQuoteId(persistedQuote.id);
                        setCurrentView('quote_detail');
                        return persistedQuote;
                      }
                  }}
                  onCancel={() => {
                    setDuplicateQuoteSource(null);
                    setEditQuoteSource(null);
                    setCurrentView(editQuoteSource ? 'quote_detail' : 'dashboard');
                  }}
                />
                </Suspense>
              </motion.div>
            )}

            {currentView === 'quote_detail' && selectedQuoteId && (
              <motion.div
                key="quoteDetail"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
              >
                <Suspense fallback={<PageFallback />}>
                {(() => {
                  const q = quotes.find(quote => quote.id === selectedQuoteId);
                  if (!q) return <p className="p-8 text-center text-zinc-400">Carregando...</p>;
                  return (
                    <QuoteDetail
                      quote={q}
                      userProfile={userProfile}
                      onBack={() => {
                        setSelectedQuoteId(null);
                        setCurrentView('dashboard');
                      }}
                      onEdit={(quote) => {
                        setEditQuoteSource(quote);
                        setDuplicateQuoteSource(null);
                        setCurrentView('create_quote');
                      }}
                      onDuplicate={(quote) => {
                        setDuplicateQuoteSource(quote);
                        setEditQuoteSource(null);
                        setCurrentView('create_quote');
                      }}
                       onQuoteUpdated={async (updatedQuote) => { await updateQuoteRemote(updatedQuote); }}
                       onQuoteDeleted={async (deletedId) => {
                         const deleted = await deleteQuoteRemote(deletedId);
                         if (deleted) {
                           setSelectedQuoteId(null);
                           setCurrentView('dashboard');
                         }
                       }}
                    />
                  );
                })()}
                </Suspense>
              </motion.div>
            )}

            {currentView === 'clients' && (
              <motion.div
                key="clPage"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <Suspense fallback={<PageFallback />}>
                <ClientsPage
                  clients={clients}
                  quotes={quotes}
                  userId={user.uid}
                   onClientAdded={async (c) => {
                     setClients([c, ...clients]);
                     await supabase.from('clients').upsert({
                       id: c.id, user_id: user?.uid, name: c.name, phone: c.phone,
                       company: c.company || null, vehicle_or_service: c.vehicleOrService || null,
                       notes: c.notes || null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
                     }, { onConflict: 'id' });
                   }}
                   onClientUpdated={async (updatedClient) => {
                     setClients(clients.map(c => c.id === updatedClient.id ? updatedClient : c));
                     await supabase.from('clients').update({
                       name: updatedClient.name, phone: updatedClient.phone,
                       company: updatedClient.company || null, vehicle_or_service: updatedClient.vehicleOrService || null,
                       notes: updatedClient.notes || null, updated_at: new Date().toISOString(),
                     }).eq('id', updatedClient.id);
                   }}
                   onClientDeleted={async (clientId) => {
                     setClients(clients.filter(c => c.id !== clientId));
                     await supabase.from('clients').delete().eq('id', clientId);
                   }}
                  onSelectQuote={(quoteId) => {
                    setSelectedQuoteId(quoteId);
                    setCurrentView('quote_detail');
                  }}
                />
                </Suspense>
              </motion.div>
            )}

            {currentView === 'services' && (
              <motion.div
                key="svPage"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <Suspense fallback={<PageFallback />}>
                <ServicesPage
                  services={services}
                  userId={user.uid}
                   onServiceAdded={async (newService) => {
                     setServices([newService, ...services]);
                     await supabase.from('services').upsert({
                       id: newService.id, user_id: user?.uid, name: newService.name,
                       description: newService.description || null, unit_price: newService.unitPrice,
                       category: newService.category, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
                     }, { onConflict: 'id' });
                   }}
                   onServiceUpdated={async (updatedService) => {
                     setServices(services.map(i => i.id === updatedService.id ? updatedService : i));
                     await supabase.from('services').update({
                       name: updatedService.name, description: updatedService.description || null,
                       unit_price: updatedService.unitPrice, category: updatedService.category,
                       updated_at: new Date().toISOString(),
                     }).eq('id', updatedService.id);
                   }}
                   onServiceDeleted={async (deletedId) => {
                     setServices(services.filter(i => i.id !== deletedId));
                     await supabase.from('services').delete().eq('id', deletedId);
                   }}
                />
                </Suspense>
              </motion.div>
            )}

            {currentView === 'settings' && (
              <motion.div
                key="stPage"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <Suspense fallback={<PageFallback />}>
                <SettingsPage
                   userProfile={userProfile}
                   onProfileUpdated={async (updatedProfile) => {
                     const session = (await supabase.auth.getSession()).data.session;
                     if (!session?.access_token) throw new Error('Sua sessão expirou. Entre novamente.');
                     const response = await fetch('/api/profile', {
                       method: 'PUT',
                       headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
                       body: JSON.stringify({
                         display_name: updatedProfile.displayName,
                         email: updatedProfile.email,
                         onboarding_completed: true,
                         company_name: updatedProfile.companyName,
                         tax_id: updatedProfile.taxID,
                         company_logo: updatedProfile.companyLogo,
                         whatsapp_number: updatedProfile.whatsappNumber,
                         whatsapp_template: updatedProfile.whatsappTemplate,
                         payment_info: updatedProfile.paymentInfo,
                         quote_color: updatedProfile.quoteColor,
                         address: updatedProfile.address,
                         profession: updatedProfile.profession,
                         brand_name: updatedProfile.brandName,
                         brand_tone: updatedProfile.brandTone,
                       }),
                     });
                     if (!response.ok) {
                       const result = await response.json().catch(() => ({}));
                       throw new Error(result.error || 'Não foi possível salvar as configurações.');
                     }
                     setUserProfile(updatedProfile);
                    }}
                  />
                </Suspense>
                </motion.div>
             )}

             {currentView === 'billing' && (
              <motion.div
                key="billPage"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <Suspense fallback={<PageFallback />}>
                <BillingPage
                   userProfile={userProfile}
                   onProfileUpdated={(updatedProfile) => {
                     setUserProfile(updatedProfile);
                     // O plano é atualizado pelo webhook autenticado do Asaas.
                    }}
                  />
                  </Suspense>
              </motion.div>
            )}

            {currentView === 'analytics' && (
                          <motion.div
                            key="anPage"
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                          >
                            <Suspense fallback={<PageFallback />}>
                            <AnalyticsPage quotes={quotes} plan={userProfile?.activePlan || 'free'} />
                            </Suspense>
                          </motion.div>
                        )}

                        {currentView === 'conversations' && (
                          <motion.div
                            key="convPage"
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                          >
                            <Suspense fallback={<PageFallback />}>
                            <WiaContactPage userProfile={userProfile} />
                            </Suspense>
                          </motion.div>
                        )}

                        {currentView === 'inbox' && (
                          <motion.div
                            key="inboxPage"
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                          >
                            <Suspense fallback={<PageFallback />}>
                            <InboxPage
                              inbox={inbox}
                              selectedConversationId={selectedConversationId}
                              onSelectConversation={setSelectedConversationId}
                            />
                            </Suspense>
                          </motion.div>
                        )}
          </AnimatePresence>
        </div>

        {/* Mobile App Bottom Navigation (Tubelight Pill Style) */}
        <TubelightNavbar
          currentView={currentView}
          setCurrentView={setCurrentView}
          setSelectedQuoteId={setSelectedQuoteId}
        />
        <LiquidMorphFloatingMenu
          isOpen={isSidebarOpen}
          onOpenChange={setIsSidebarOpen}
          items={[
            { label: 'Painel', active: currentView === 'dashboard', onClick: () => { setSelectedQuoteId(null); setCurrentView('dashboard'); } },
            { label: 'Orçamentos', active: currentView === 'quotes', onClick: () => { setSelectedQuoteId(null); setCurrentView('quotes'); } },
            { label: 'Novo orçamento', active: currentView === 'create_quote', onClick: () => { setSelectedQuoteId(null); setCurrentView('create_quote'); } },
            { label: 'Clientes', active: currentView === 'clients', onClick: () => { setSelectedQuoteId(null); setCurrentView('clients'); } },
            { label: 'Catálogo', active: currentView === 'services', onClick: () => { setSelectedQuoteId(null); setCurrentView('services'); } },
            { label: 'Analytics', active: currentView === 'analytics', onClick: () => { setSelectedQuoteId(null); setCurrentView('analytics'); } },
                        { label: 'WIA', active: currentView === 'conversations', onClick: () => { setSelectedQuoteId(null); setCurrentView('conversations'); } },
                        { label: inbox.pendingApprovalCount > 0 ? `Conversas (${inbox.pendingApprovalCount})` : 'Conversas', active: currentView === 'inbox', onClick: () => { setSelectedQuoteId(null); setCurrentView('inbox'); } },
                        { label: 'Configurações', active: currentView === 'settings', onClick: () => { setSelectedQuoteId(null); setCurrentView('settings'); } },
            { label: 'Planos', active: currentView === 'billing', onClick: () => { setSelectedQuoteId(null); setCurrentView('billing'); } },
          ]}
        />
      </main>
    </div>
    {toast && (
      <div className="fixed bottom-6 right-6 z-[200] bg-zinc-900 text-white px-5 py-3 rounded-2xl border border-zinc-800 shadow-2xl text-sm font-bold max-w-xs flex items-center gap-2">
        {toast.type === 'error' ? <AlertCircle className="w-4 h-4 text-red-400 shrink-0" /> : <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />}
        {toast.message}
      </div>
    )}
    </>
  );
}
