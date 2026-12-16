import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  User, 
  Phone, 
  Car, 
  FileText, 
  Plus, 
  Trash2, 
  CheckCircle, 
  Download, 
  Calendar, 
  ChevronRight, 
  ChevronLeft, 
  Search,
  Tag,
  DollarSign,
  AlertCircle,
  Clock,
  Mail,
  Briefcase,
  Sparkles
} from 'lucide-react';
import { Quote, QuoteItem, SavedClient, SavedService, UserProfile, Timestamp } from '../types';
import { formatCurrency, formatBRL, formatPhone } from '../utils/format';
import { improveQuoteCopy, QuoteTone } from '../lib/localCopywriter';
import { supabase } from '../lib/supabase';
import { saveWiaWhatsAppMessage } from '../lib/wia-quote-message';
import WiaQuoteStarter, { type WiaQuoteDraft, type WiaPriceSource } from './WiaQuoteStarter';

interface CreateQuoteProps {
  userProfile: UserProfile | null;
  savedClients: SavedClient[];
  savedServices: SavedService[];
  duplicateQuoteSource?: Quote | null;
  editQuoteSource?: Quote | null;
  onQuoteCreated: (quote: Quote) => Promise<Quote>;
  onCancel: () => void;
  onClientAdded?: (client: SavedClient) => void;
  onOpenQuote?: (quoteId: string) => void;
}

export default function CreateQuote({ 
  userProfile, 
  savedClients, 
  savedServices, 
  duplicateQuoteSource,
  editQuoteSource,
  onQuoteCreated, 
  onCancel,
  onClientAdded,
  onOpenQuote
}: CreateQuoteProps) {
  // Step 0: WIA builds the quote from a description, a pasted message or a voice note.
  const [step, setStep] = useState(editQuoteSource || duplicateQuoteSource ? 1 : 0);
  const [wiaDraft, setWiaDraft] = useState<WiaQuoteDraft | null>(null);
  const [wiaPriceSources, setWiaPriceSources] = useState<Record<string, WiaPriceSource>>({});
  const [wiaMessage, setWiaMessage] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Step 1: Client Data
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [clientEmail, setClientEmail] = useState('');
  const [clientVehicleOrService, setClientVehicleOrService] = useState('');
  const [notes, setNotes] = useState('');
  const [searchClientQuery, setSearchClientQuery] = useState('');
  const [showClientSuggested, setShowClientSuggested] = useState(false);

  // Step 2: Edit Items
  const [items, setItems] = useState<QuoteItem[]>([
    { id: '1', name: '', description: '', quantity: 1, unitPrice: 0, discount: 0 }
  ]);
  const [searchServiceQuery, setSearchServiceQuery] = useState('');
  const [activeItemIndexForServiceSearch, setActiveItemIndexForServiceSearch] = useState<number | null>(null);

  // Step 3: Terms
  const [validValueDays, setValidValueDays] = useState(10);
  const [paymentInstructions, setPaymentInstructions] = useState(userProfile?.paymentInfo || '');
  const [taxes, setTaxes] = useState<number>(0);
  const [quoteTone, setQuoteTone] = useState<QuoteTone>((userProfile?.brandTone as QuoteTone) || 'comercial');

  // Use useEffect to prefill if duplication or editing source is active
  useEffect(() => {
    const source = editQuoteSource || duplicateQuoteSource;
    if (source) {
      setClientName(source.clientName || '');
      setClientPhone(source.clientPhone || '');
      setCustomerId(source.customerId || null);
      setClientEmail(source.clientEmail || '');
      setClientVehicleOrService(source.clientVehicleOrService || '');
      setNotes(source.notes || '');
      // Deep clone items so modified IDs won't conflict
      setItems(source.items.map(item => ({ 
        ...item, 
        id: editQuoteSource ? item.id : crypto.randomUUID().replace(/-/g, '').substring(0, 7) 
      })));
      setValidValueDays(source.validValueDays || 10);
      setPaymentInstructions(source.paymentInstructions || '');
      setTaxes(source.taxes || 0);
    }
  }, [editQuoteSource, duplicateQuoteSource]);

  // Result state
  const [createdQuote, setCreatedQuote] = useState<Quote | null>(null);

  const [isEnhancingIndex, setIsEnhancingIndex] = useState<number | null>(null);

  const applyWiaDraft = (draft: WiaQuoteDraft) => {
    const known = draft.clientName
      ? savedClients.find(c => c.name.trim().toLowerCase() === draft.clientName.trim().toLowerCase())
      : undefined;
    setClientName(known?.name || draft.clientName);
    setClientPhone(draft.clientPhone || known?.phone || '');
    setCustomerId(known?.id || null);
    setClientVehicleOrService(draft.title);
    setNotes(draft.notes);
    if (draft.paymentInstructions) setPaymentInstructions(draft.paymentInstructions);
    setValidValueDays(draft.validValueDays || 10);
    const sources: Record<string, WiaPriceSource> = {};
    setItems(draft.items.map(item => {
      const id = crypto.randomUUID().replace(/-/g, '').substring(0, 7);
      sources[id] = item.priceSource;
      return { id, ...(item.catalogItemId ? { catalogItemId: item.catalogItemId } : {}), name: item.name,
        description: item.description, quantity: item.quantity, unitPrice: item.unitPrice, discount: 0 };
    }));
    setWiaPriceSources(sources);
    setWiaMessage(draft.whatsappMessage);
    setWiaDraft(draft);
    setErrorMessage(null);
    // Jump straight to the items when the client is already identified.
    setStep((known?.name || draft.clientName) && (draft.clientPhone || known?.phone) ? 2 : 1);
  };


  const handleImproveItem = async (index: number) => {
    setIsEnhancingIndex(index);
    try {
      const item = items[index];
      
      const result = improveQuoteCopy({
        profession: userProfile?.profession || 'Design & Tecnologia',
        tone: quoteTone,
        items: [item],
        clientName: clientName || 'Cliente',
        clientVehicleOrService: clientVehicleOrService || 'Prestação de Serviço',
        notes: notes,
        paymentInstructions: paymentInstructions,
      });

      if (result && result.items && result.items.length > 0) {
        const enhancedItem = result.items[0];
        const updated = [...items];
        updated[index] = {
          ...updated[index],
          name: enhancedItem.name || item.name,
          description: enhancedItem.description || item.description
        };
        setItems(updated);
        
        if (result.notes && !notes) {
          setNotes(result.notes);
        }
        if (result.paymentInstructions && !paymentInstructions) {
          setPaymentInstructions(result.paymentInstructions);
        }
      }
    } catch (err) {
      console.warn('Error enhancing item:', err);
    } finally {
      setTimeout(() => setIsEnhancingIndex(null), 300);
    }
  };

  const handleApplyToneToQuote = () => {
    if (items.some(item => !item.name.trim())) {
      setErrorMessage('Preencha o nome dos itens antes de aplicar o tom.');
      return;
    }
    setErrorMessage(null);
    const result = improveQuoteCopy({
      profession: userProfile?.profession || 'Serviços',
      tone: quoteTone,
      items,
      clientName: clientName || 'Cliente',
      clientVehicleOrService: clientVehicleOrService || 'prestação de serviço',
      notes,
      paymentInstructions,
    });
    setItems(result.items);
    setNotes(result.notes);
    setPaymentInstructions(result.paymentInstructions);
  };

  // Auto-fill values on user profile load
  useEffect(() => {
    if (userProfile?.paymentInfo) {
      setPaymentInstructions(userProfile.paymentInfo);
    }
  }, [userProfile]);

  // Totals calculations
  const calculateTotals = () => {
    let subtotal = 0;
    let discountTotal = 0;
    
    items.forEach(item => {
      const itemSub = item.quantity * item.unitPrice;
      const itemDisc = itemSub * (item.discount / 100);
      subtotal += itemSub;
      discountTotal += itemDisc;
    });

    const total = subtotal - discountTotal + (Number(taxes) || 0);

    return {
      subtotal,
      discountTotal,
      total
    };
  };

  const { subtotal, discountTotal, total } = calculateTotals();

  // Handlers for Items
  const handleAddItem = () => {
    const newItem: QuoteItem = {
      id: crypto.randomUUID().replace(/-/g, '').substring(0, 7),
      name: '',
      description: '',
      quantity: 1,
      unitPrice: 0,
      discount: 0
    };
    setItems([...items, newItem]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length === 1) {
      setItems([{ id: '1', name: '', description: '', quantity: 1, unitPrice: 0, discount: 0 }]);
      return;
    }
    setItems(items.filter((_, i) => i !== index));
  };

  const handleUpdateItemField = (index: number, field: keyof QuoteItem, value: any) => {
    const updated = [...items];
    updated[index] = {
      ...updated[index],
      [field]: value
    };
    setItems(updated);
  };

  // Autocomplete service template selection
  const handleQuickInsertService = (index: number, service: SavedService) => {
    const updated = [...items];
    updated[index] = {
      ...updated[index],
      name: service.name,
      description: service.description || '',
      unitPrice: service.unitPrice,
      catalogItemId: service.id,
    };
    setItems(updated);
    setActiveItemIndexForServiceSearch(null);
  };

  // Autocomplete client selection
  const handleQuickSelectClient = (client: SavedClient) => {
    setCustomerId(client.id);
    setClientName(client.name);
    setClientPhone(client.phone);
    setClientVehicleOrService(client.vehicleOrService || '');
    if (client.notes) {
      setNotes(client.notes);
    }
    setShowClientSuggested(false);
  };

  // Next steps validation
  const validateStep = (currentStep: number) => {
    if (currentStep === 1) {
      if (!clientName.trim()) {
        setErrorMessage('Por favor, informe o nome do cliente.');
        document.getElementById('quote-client-name')?.focus();
        return false;
      }
      if (!clientPhone.trim()) {
        setErrorMessage('Por favor, informe o telefone do cliente.');
        document.getElementById('quote-client-phone')?.focus();
        return false;
      }
    }
    if (currentStep === 2) {
      // Check if name is non-empty, price is non-negative, and quantity >= 1
      const invalidNameOrPrice = items.some(item => !item.name.trim() || item.unitPrice < 0);
      if (invalidNameOrPrice) {
        setErrorMessage('Preencha o nome de todos os itens e garanta que não existem valores unitários negativos.');
        return false;
      }
      const invalidQuantity = items.some(item => item.quantity < 1);
      if (invalidQuantity) {
        setErrorMessage('A quantidade de cada item deve ser igual ou superior a 1.');
        return false;
      }
      const invalidDiscount = items.some(item => item.discount < 0 || item.discount > 100);
      if (invalidDiscount) {
        setErrorMessage('O desconto concedido por item deve estar obrigatoriamente entre 0% e 100%.');
        return false;
      }
    }
    if (currentStep === 3) {
      if (Number(taxes) < 0) {
        setErrorMessage('Ajustes ou taxas extras não podem possuir valor negativo.');
        return false;
      }
      if (total < 0) {
        setErrorMessage('O valor final estimado do orçamento não pode ser negativo. Revise descontos ou acréscimos aplicados.');
        return false;
      }
    }
    setErrorMessage(null);
    return true;
  };

  const handleNextStep = () => {
    if (validateStep(step)) {
      setStep(step + 1);
    }
  };

  const handlePrevStep = () => {
    setErrorMessage(null);
    setStep(step - 1);
  };

  // Submit quote locally and save client if needed
  const handleFinalize = async () => {
    if (!validateStep(3)) return;
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const userUid = userProfile?.uid || 'anonymous';
      const quoteId = editQuoteSource ? editQuoteSource.id : crypto.randomUUID();
      
      // Auto-generate random Quote Number or keep original
      const quoteNumberStr = editQuoteSource ? editQuoteSource.quoteNumber : Math.floor(1000 + Math.random() * 9000).toString();

      const newQuote: Quote = {
        id: quoteId,
        userId: userUid,
        quoteNumber: quoteNumberStr,
        clientName,
        clientPhone,
        customerId,
        clientEmail,
        clientVehicleOrService,
        notes,
        items,
        subtotal,
        discountTotal,
        taxes: Number(taxes) || 0,
        total,
        validValueDays,
        paymentInstructions,
        status: editQuoteSource ? editQuoteSource.status : 'pending',
        createdAt: editQuoteSource ? editQuoteSource.createdAt : Timestamp.now(),
        updatedAt: Timestamp.now()
      };

      // O servidor devolve o UUID, número e totais definitivos.
      const persistedQuote = await onQuoteCreated(newQuote);

      // 2. Notify parent if client is new so client list updates
      const existingClientRef = savedClients.find(c => c.name.toLowerCase() === clientName.toLowerCase() || c.phone === clientPhone);
      if (!existingClientRef && onClientAdded) {
        const clientUid = 'cl_' + crypto.randomUUID().replace(/-/g, '').substring(0, 7);
        onClientAdded({
          id: clientUid,
          userId: userUid,
          name: clientName,
          phone: clientPhone,
          vehicleOrService: clientVehicleOrService,
          notes,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now()
        });
      }

      if (wiaMessage.trim()) saveWiaWhatsAppMessage(persistedQuote.id, wiaMessage);
      setCreatedQuote(persistedQuote);
      setStep(4);
    } catch (err: any) {
      console.error(err);
      setErrorMessage('Erro ao persistir o orçamento.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const serverTimestampOrNow = () => {
    return Timestamp.now();
  };

  // Helper date adder
  const getValidityDateStr = () => {
    const d = new Date();
    d.setDate(d.getDate() + validValueDays);
    return d.toLocaleDateString('pt-BR');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      {/* Header Bar */}
      <div className="flex items-center justify-between mb-8 pb-4 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h1 className="text-2xl font-display font-extrabold text-zinc-900 dark:text-white">
            {step === 4 ? 'Proposta Comercial Pronta!' : 'Criar Nova Proposta'}
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {step === 0 ? 'Conte o que o cliente quer e a WIA monta tudo' : step === 4 ? 'Orçamento salvo; gere o link no detalhe antes de compartilhar' : `Passo ${step} de 3 - ${step === 1 ? 'Identificação do Cliente' : step === 2 ? 'Escopo & Proposta' : 'Envio & Condições Comercial'}`}
          </p>
        </div>
        <button 
          onClick={onCancel}
          className="text-sm font-bold text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-white px-4 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl transition-all"
        >
          {step === 4 ? 'Voltar ao App' : 'Cancelar'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Creation Form Block (Left) - 7 cols on desktop */}
        <div className="lg:col-span-7">
          <AnimatePresence mode="wait">
            {errorMessage && (
              <motion.div role="alert" id="quote-validation-error"
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="p-4 border text-sm rounded-xl flex items-center gap-2 mb-6 orkto-product-border"
                style={{ color: 'var(--orkto-critical)', background:'var(--orkto-surface-1)' }}
              >
                <AlertCircle className="w-4 h-4" />
                {errorMessage}
              </motion.div>
            )}

            {step === 0 && (
              <motion.div key="step0" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }}>
                <WiaQuoteStarter onDraft={applyWiaDraft} onManual={() => setStep(1)} />
              </motion.div>
            )}

            {wiaDraft && step >= 1 && step <= 3 && (
              <motion.div key="wia-review" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
                className="mb-6 p-4 rounded-2xl border border-orange-500/30 bg-orange-500/5 text-sm text-zinc-700 dark:text-zinc-200 space-y-2">
                <p className="font-bold flex items-center gap-2"><Sparkles className="w-4 h-4 text-orange-500" /> A WIA montou esta proposta. Revise e salve.</p>
                {Object.values(wiaPriceSources).some(source => source === 'suggested') && (
                  <p className="text-xs">Itens com <span className="font-bold text-amber-600">preço sugerido</span> não estão no seu catálogo: confira o valor.</p>
                )}
                {wiaDraft.missingInfo.length > 0 && (
                  <p className="text-xs">Falta confirmar: {wiaDraft.missingInfo.join(' · ')}</p>
                )}
              </motion.div>
            )}

            {step === 1 && (
              <motion.div 
                key="step1" 
                initial={{ opacity: 0, x: -10 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: 10 }}
                className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-xl space-y-6"
              >
                <h3 className="text-lg font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                  <User className="w-5 h-5 text-orange-500" />
                  Identificação do Cliente
                </h3>

                {/* Autocomplete sugestão de clientes */}
                <div className="relative">
                  <label htmlFor="quote-client-name" className="block text-xs font-bold text-zinc-400 uppercase tracking-widest mb-1.5">Nome do Cliente *</label>
                  <input
                    id="quote-client-name"
                    type="text"
                    value={clientName}
                    onChange={(e) => {
                      setClientName(e.target.value);
                      setShowClientSuggested(true);
                    }}
                    onFocus={() => setShowClientSuggested(true)}
                    placeholder="Ex: Carlos Santos de Souza"
                    className="w-full px-4 py-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/35"
                    required
                  />
                  {showClientSuggested && savedClients.length > 0 && (
                    <div className="absolute left-0 right-0 z-20 mt-1.5 max-h-48 overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl divide-y divide-zinc-100 dark:divide-zinc-800">
                      <div className="p-2 text-[10px] uppercase tracking-wider text-zinc-400 font-bold bg-zinc-50 dark:bg-zinc-950">Selecione cliente cadastrado</div>
                      {savedClients
                        .filter(c => c.name.toLowerCase().includes(clientName.toLowerCase()))
                        .map(client => (
                          <button
                            key={client.id}
                            type="button"
                            onClick={() => handleQuickSelectClient(client)}
                            className="w-full text-left px-4 py-2.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-orange-50 dark:hover:bg-orange-950/20 hover:text-orange-600 transition-colors flex justify-between items-center"
                          >
                            <div>
                              <span className="font-bold">{client.name}</span>
                              <span className="text-zinc-400 dark:text-zinc-500 ml-1">({client.phone})</span>
                            </div>
                            <span className="text-[9px] text-zinc-400 italic">{client.vehicleOrService}</span>
                          </button>
                        ))}
                      <button
                        type="button"
                        onClick={() => setShowClientSuggested(false)}
                        className="w-full text-center py-2 text-[10px] text-zinc-400 hover:text-orange-500 font-bold bg-zinc-50 dark:bg-zinc-950"
                      >
                        Fechar Sugestões
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label htmlFor="quote-client-phone" className="block text-xs font-bold text-zinc-400 uppercase tracking-widest mb-1.5">WhatsApp / Celular *</label>
                    <div className="relative">
                      <Phone className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" />
                      <input
                        id="quote-client-phone" inputMode="tel" autoComplete="tel"
                        type="tel"
                        value={clientPhone}
                        onChange={(e) => setClientPhone(e.target.value)}
                        placeholder="Ex: (11) 98765-4321"
                        className="w-full pl-12 pr-4 py-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/35"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="quote-client-email" className="block text-xs font-bold text-zinc-400 uppercase tracking-widest mb-1.5">E-mail do Cliente</label>
                    <div className="relative">
                      <Mail className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" />
                      <input
                        id="quote-client-email"
                        type="email"
                        value={clientEmail}
                        onChange={(e) => setClientEmail(e.target.value)}
                        placeholder="Ex: felipe@empresa.com"
                        className="w-full pl-12 pr-4 py-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-sm focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6">
                  <div>
                    <label htmlFor="quote-client-scope" className="block text-xs font-bold text-zinc-400 uppercase tracking-widest mb-1.5">Projeto / Escopo de Serviço</label>
                    <div className="relative">
                      <Briefcase className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" />
                      <input
                        id="quote-client-scope"
                        type="text"
                        value={clientVehicleOrService}
                        onChange={(e) => setClientVehicleOrService(e.target.value)}
                        placeholder="Ex: Desenvolvimento Landing Page Premium & Branding"
                        className="w-full pl-12 pr-4 py-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-orange-500"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="quote-client-notes" className="block text-xs font-bold text-zinc-400 uppercase tracking-widest mb-1.5">Observações Adicionais (Aparece no Orçamento)</label>
                  <div className="relative">
                    <FileText className="w-5 h-5 absolute left-4 top-4 text-zinc-400" />
                    <textarea
                      id="quote-client-notes"
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ex: Inclusos 3 meses de suporte e manutenção após a entrega das interfaces digitais de alta fidelidade."
                      className="w-full pl-12 pr-4 py-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-sm focus:outline-none"
                    />
                  </div>
                </div>

                <div className="pt-4 flex justify-end">
                  <button
                    type="button"
                    onClick={handleNextStep}
                    className="px-6 py-3.5 bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm rounded-2xl transition-all shadow-md shadow-orange-500/10 flex items-center gap-2 active:scale-95"
                  >
                    Próximo Passo
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div 
                key="step2" 
                initial={{ opacity: 0, x: -10 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: 10 }}
                className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-xl space-y-6"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                    <Tag className="w-5 h-5 text-orange-500" />
                    Adicionar Serviços & Itens
                  </h3>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    className="px-3.5 py-2 bg-orange-50 dark:bg-orange-950/20 text-orange-600 dark:text-orange-400 font-bold text-xs rounded-xl hover:bg-orange-100 transition-colors flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    Adicionar item
                  </button>
                </div>

                <div className="p-4 rounded-2xl border border-orange-500/20 bg-orange-500/5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                    <div className="flex-1">
                      <label className="block text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-1.5">Tom do orçamento</label>
                      <select aria-label="Tom do orçamento" value={quoteTone} onChange={(event) => setQuoteTone(event.target.value as QuoteTone)} className="w-full px-3 py-2.5 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-orange-500">
                        <option value="comercial">Comercial — direto para fechar</option>
                        <option value="técnico">Técnico — preciso e detalhado</option>
                        <option value="formal">Formal — sóbrio e institucional</option>
                        <option value="criativo">Criativo — leve e marcante</option>
                      </select>
                    </div>
                    <button type="button" onClick={handleApplyToneToQuote} className="px-4 py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2">
                      <Sparkles className="w-4 h-4" /> Aplicar ao orçamento
                    </button>
                  </div>
                  <p className="text-[10px] text-zinc-500">Reescrita local por modelos de texto prontos. Sem IA, sem envio de dados e totalmente editável.</p>
                </div>

                <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
                  {items.map((item, index) => (
                    <div 
                      key={item.id} 
                      className="p-4 bg-zinc-50 dark:bg-zinc-950 rounded-2xl border border-zinc-200 dark:border-zinc-800/80 space-y-3 relative group"
                    >
                      {/* Search Catalog Widget popup anchor */}
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-xs font-bold text-zinc-400 flex items-center gap-2">
                          Item #{index + 1}
                          {wiaPriceSources[item.id] === 'suggested' && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400">Preço sugerido pela WIA</span>}
                          {wiaPriceSources[item.id] === 'missing' && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700 dark:bg-red-950/30 dark:text-red-400">Informe o preço</span>}
                          {wiaPriceSources[item.id] === 'catalog' && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400">Do catálogo</span>}
                        </span>
                        {items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(index)}
                            className="text-red-500 hover:text-red-700 p-1 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/20 transition-all opacity-0 group-hover:opacity-100 focus:opacity-100"
                            title="Remover Item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {/* Title & Catalog selection */}
                        <div className="md:col-span-2 relative">
                          <input
                            type="text"
                            aria-label={`Nome do item ${index + 1}`}
                            value={item.name}
                            onChange={(e) => handleUpdateItemField(index, 'name', e.target.value)}
                            onFocus={() => setActiveItemIndexForServiceSearch(index)}
                            placeholder="Nome (Ex: Landing Page Premium ou Consultoria UX)"
                            className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-1 focus:ring-orange-500"
                            required
                          />
                          
                          {/* Service catalog suggestions list */}
                          {activeItemIndexForServiceSearch === index && savedServices.length > 0 && (
                            <div className="absolute left-0 right-0 z-30 mt-1 max-h-36 overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-xl scrollbar-thin">
                              <div className="p-2 text-[10px] uppercase tracking-wider text-zinc-400 font-bold bg-zinc-50 dark:bg-zinc-950 flex justify-between items-center">
                                <span>Importar do Catálogo</span>
                                <button type="button" onClick={() => setActiveItemIndexForServiceSearch(null)} className="text-red-500 hover:underline">Fechar</button>
                              </div>
                              {savedServices
                                .filter(s => s.name.toLowerCase().includes(item.name.toLowerCase()))
                                .map(service => (
                                  <button
                                    key={service.id}
                                    type="button"
                                    onClick={() => handleQuickInsertService(index, service)}
                                    className="w-full text-left px-3 py-2 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-orange-50 dark:hover:bg-orange-950/20 hover:text-orange-600 transition-colors flex justify-between items-center border-t border-zinc-100 dark:border-zinc-800"
                                  >
                                    <span className="font-bold">{service.name}</span>
                                    <span className="font-mono text-zinc-500">{formatBRL(service.unitPrice)}</span>
                                  </button>
                                ))}
                            </div>
                          )}
                        </div>

                        <div>
                          <input
                            type="text"
                            aria-label={`Descrição do item ${index + 1}`}
                            value={item.description}
                            onChange={(e) => handleUpdateItemField(index, 'description', e.target.value)}
                            placeholder="Descritivo do escopo / entregas"
                            className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Local deterministic copy action */}
                      <div className="flex items-center justify-between gap-2 border-t border-zinc-100 dark:border-zinc-800/60 pt-2 text-xs">
                        <button
                          type="button"
                          onClick={() => handleImproveItem(index)}
                          disabled={isEnhancingIndex === index}
                          className="px-3 py-1.5 bg-orange-500/10 text-[#FF5A00] hover:bg-orange-500/20 border border-orange-500/20 rounded-xl text-[10px] font-bold flex items-center gap-1.5 transition-all disabled:opacity-40"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#FF5A00] animate-pulse" />
                          {isEnhancingIndex === index ? 'Aprimorando texto...' : 'Aprimorar este item'}
                        </button>
                        <span className="text-[10px] text-zinc-400 italic">Conversão baseada em copy de alta relevância</span>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-[10px] text-zinc-400 font-bold tracking-wider mb-1">Quantidade</label>
                          <input
                            type="number"
                            aria-label={`Quantidade do item ${index + 1}`}
                            min="1"
                            value={item.quantity}
                            onChange={(e) => handleUpdateItemField(index, 'quantity', parseInt(e.target.value) || 1)}
                            className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] text-zinc-400 font-bold tracking-wider mb-1">Valor Unitário (R$)</label>
                          <input
                            type="number"
                            aria-label={`Valor unitário do item ${index + 1}`}
                            min="0"
                            step="0.01"
                            value={item.unitPrice || ''}
                            onChange={(e) => handleUpdateItemField(index, 'unitPrice', parseFloat(e.target.value) || 0)}
                            placeholder="0,00"
                            className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none text-right font-mono"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] text-zinc-400 font-bold tracking-wider mb-1">Desconto (%)</label>
                          <input
                            type="number"
                            aria-label={`Desconto do item ${index + 1} em porcentagem`}
                            min="0"
                            max="100"
                            value={item.discount || ''}
                            onChange={(e) => handleUpdateItemField(index, 'discount', Math.min(100, Math.max(0, parseInt(e.target.value) || 0)))}
                            placeholder="Ex: 5"
                            className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs sm:text-sm focus:outline-none text-right"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-4 flex justify-between border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={handlePrevStep}
                    className="px-4 py-3 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-white font-bold text-sm rounded-2xl transition-all flex items-center gap-1 active:scale-95"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={handleNextStep}
                    className="px-6 py-3.5 bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm rounded-2xl transition-all shadow-md shadow-orange-500/10 flex items-center gap-2 active:scale-95"
                  >
                    Próximo Passo
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div 
                key="step3" 
                initial={{ opacity: 0, x: -10 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: 10 }}
                className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-xl space-y-6"
              >
                <h3 className="text-lg font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                  <Clock className="w-5 h-5 text-orange-500" />
                  Validade & Pagamento
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-widest mb-1.5">Validade do Orçamento (Dias) *</label>
                    <select
                      aria-label="Validade do Orçamento (Dias)"
                      value={validValueDays}
                      onChange={(e) => setValidValueDays(parseInt(e.target.value) || 10)}
                      className="w-full px-4 py-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/35"
                    >
                      <option value={3}>3 Dias (Urgente)</option>
                      <option value={5}>5 Dias</option>
                      <option value={10}>10 Dias</option>
                      <option value={15}>15 Dias</option>
                      <option value={30}>30 Dias</option>
                    </select>
                    <p className="text-[10px] text-zinc-400 mt-1">Válido até o dia: {getValidityDateStr()}</p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-widest mb-1.5">Ajustes / Taxa Extra (Opcional)</label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400 text-xs font-bold font-mono">R$</span>
                      <input
                        aria-label="Ajustes / Taxa Extra (Opcional)"
                        type="number"
                        min="0"
                        step="0.01"
                        value={taxes || ''}
                        onChange={(e) => setTaxes(parseFloat(e.target.value) || 0)}
                        placeholder="0,00"
                        className="w-full pl-11 pr-4 py-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/35 text-right font-mono"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="quote-payment-instructions" className="block text-xs font-bold text-zinc-400 uppercase tracking-widest mb-1.5">Instruções de Pagamento / Cobrança</label>
                  <textarea
                    id="quote-payment-instructions"
                    rows={4}
                    value={paymentInstructions}
                    onChange={(e) => setPaymentInstructions(e.target.value)}
                    placeholder="Instruções de pagamento para o cliente..."
                    className="w-full px-4 py-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/35"
                  />
                </div>

                <div className="pt-4 flex justify-between border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={handlePrevStep}
                    className="px-4 py-3 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-white font-bold text-sm rounded-2xl transition-all flex items-center gap-1 active:scale-95"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={handleFinalize}
                    disabled={isSubmitting}
                    className="px-8 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-2xl transition-all shadow-md shadow-emerald-500/10 flex items-center gap-2 active:scale-95 disabled:opacity-50"
                  >
                    {isSubmitting ? 'Gerando Orçamento...' : 'Gerar Orçamento Agora'}
                    <CheckCircle className="w-5 h-5" />
                  </button>
                </div>
              </motion.div>
            )}

            {step === 4 && createdQuote && (
              <motion.div 
                key="step4" 
                initial={{ opacity: 0, scale: 0.95 }} 
                animate={{ opacity: 1, scale: 1 }}
                className="bg-zinc-900 text-white border border-zinc-800 rounded-3xl p-6 shadow-2xl space-y-6 relative"
              >
                <div className="w-16 h-16 bg-emerald-500/10 border border-emerald-500/25 rounded-full flex items-center justify-center mx-auto text-emerald-400">
                  <CheckCircle className="w-8 h-8" />
                </div>
                
                <div className="text-center">
                  <h3 className="text-xl font-display font-bold">Orçamento Gerado com Sucesso!</h3>
                  <p className="text-zinc-400 text-xs mt-1">Orçamento número #{createdQuote.quoteNumber} para {createdQuote.clientName}</p>
                </div>

                {wiaMessage ? (
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 space-y-3">
                    <label htmlFor="wia-whatsapp-message" className="block text-xs font-bold text-zinc-400 uppercase tracking-widest">Mensagem da WIA para o cliente</label>
                    <textarea id="wia-whatsapp-message" value={wiaMessage} onChange={event => setWiaMessage(event.target.value)} rows={5}
                      className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-zinc-100 focus:outline-none focus:ring-1 focus:ring-orange-500" />
                    {onOpenQuote && (
                      <button type="button" onClick={() => { saveWiaWhatsAppMessage(createdQuote.id, wiaMessage); onOpenQuote(createdQuote.id); }} disabled={!wiaMessage.trim()}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-extrabold disabled:opacity-60">
                        Abrir proposta para gerar o link e enviar
                      </button>
                    )}
                    <p className="text-[11px] text-zinc-500">No detalhe, gere o link validado pelo Catálogo. O botão do WhatsApp já usa esta mensagem com o link no final.</p>
                  </div>
                ) : (
                  <p className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-xs text-zinc-300">
                    O orçamento foi salvo. Abra o detalhe para gerar um link validado pelo Catálogo. Nenhuma entrega foi confirmada.
                  </p>
                )}

                <div className="pt-4 border-t border-zinc-800 text-center">
                  <button
                    type="button"
                    onClick={onCancel}
                    className="text-xs text-zinc-400 hover:text-white font-medium underline"
                  >
                    Ir para o Dashboard
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Live Preview Column (Right) - 5 cols on desktop */}
        <div className="lg:col-span-5 lg:sticky lg:top-24">
          <div className="flex items-center justify-between mb-3 px-1">
            <span className="text-xs font-extrabold uppercase tracking-widest text-zinc-400 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
              Prévia da proposta
            </span>
            <span className="text-[10px] text-zinc-400 font-medium bg-zinc-200 dark:bg-zinc-800 px-2 py-0.5 rounded">Não salva</span>
          </div>

          {/* Quote Bill Mock Container */}
          <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-2xl relative text-zinc-950 dark:text-zinc-50 overflow-hidden font-sans border-t-[8px]" style={{ borderColor: userProfile?.quoteColor || '#f97316' }}>
            {/* Mock Header */}
            <div className="flex justify-between items-start gap-3 mb-6">
              <div>
                <h4 className="font-display font-extrabold text-base tracking-tight leading-tight uppercase">
                  {userProfile?.companyName || 'Sua Empresa'}
                </h4>
                <p className="text-[9px] text-zinc-400 font-mono mt-0.5">
                  {userProfile?.address || 'Endereço não informado'}
                </p>
                <p className="text-[9px] text-zinc-400 font-mono">
                  WhatsApp: {userProfile?.whatsappNumber ? formatPhone(userProfile.whatsappNumber) : 'não informado'}
                </p>
              </div>
              <div className="text-right">
                <span className="text-[8px] font-bold px-1.5 py-0.5 bg-orange-100 text-orange-700 dark:bg-orange-950/20 dark:text-orange-400 rounded-md uppercase">ORÇAMENTO</span>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">Número definido ao salvar</p>
                <p className="text-[8px] text-zinc-400 font-mono">{new Date().toLocaleDateString('pt-BR')}</p>
              </div>
            </div>

            {/* Mock Client Box */}
            <div className="p-3 bg-zinc-50 dark:bg-zinc-900 rounded-2xl mb-5 text-[10px] sm:text-xs">
              <p className="text-[8px] font-bold text-zinc-400 uppercase tracking-widest">CLIENTE</p>
              <p className="font-bold text-zinc-900 dark:text-zinc-50 mt-0.5">{clientName || 'Nome do Cliente'}</p>
              <div className="flex justify-between items-center text-zinc-500 mt-1 text-[9px]">
                <span>Contatos: {clientPhone ? formatPhone(clientPhone) : '(00) 00000-0000'}</span>
                {clientVehicleOrService && <span className="font-bold text-zinc-700 dark:text-zinc-300 bg-zinc-200 dark:bg-zinc-800 rounded px-1">{clientVehicleOrService}</span>}
              </div>
            </div>

            {/* Mock items list */}
            <div className="space-y-2 mb-6">
              <div className="flex justify-between text-[8px] font-extrabold text-zinc-400 border-b pb-1 dark:border-zinc-800">
                <span>DESCRIÇÃO</span>
                <span className="text-right">SUBTOTAL</span>
              </div>
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-40 overflow-y-auto pr-1">
                {items.map((item, idx) => {
                  const itemSub = item.quantity * item.unitPrice;
                  const itemDisc = itemSub * (item.discount / 100);
                  const itemTotal = itemSub - itemDisc;
                  return (
                    <div key={item.id || idx} className="py-2 flex justify-between gap-2 text-[10px] leading-tight">
                      <div className="min-w-0 pr-2">
                        <p className="font-bold text-zinc-800 dark:text-zinc-100 truncate">{item.name || `Item #${idx+1}`}</p>
                        {item.description && <p className="text-[8px] text-zinc-400 truncate">{item.description}</p>}
                        <span className="text-[8px] text-zinc-400">{item.quantity}un x {formatBRL(item.unitPrice)}</span>
                        {item.discount > 0 && <span className="text-[8px] text-emerald-500 font-bold ml-1.5">-{item.discount}%</span>}
                      </div>
                      <span className="font-mono text-zinc-700 dark:text-zinc-300 font-medium whitespace-nowrap align-bottom">{formatBRL(itemTotal)}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Mock Notes */}
            {notes && (
              <div className="p-3 bg-orange-100/10 border border-orange-500/10 rounded-2xl text-[9px] text-zinc-500 dark:text-zinc-400 leading-relaxed mb-6">
                <p className="font-bold text-zinc-700 dark:text-zinc-300 mb-0.5">Observações:</p>
                {notes}
              </div>
            )}

            {/* Calculations Panel */}
            <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 space-y-1.5 text-xs">
              <div className="flex justify-between text-zinc-400 text-[10px]">
                <span>Subtotal dos Serviços</span>
                <span className="font-mono">{formatBRL(subtotal)}</span>
              </div>

              {discountTotal > 0 && (
                <div className="flex justify-between text-emerald-500 font-bold text-[10px]">
                  <span>Descontos Aplicados</span>
                  <span className="font-mono">-{formatBRL(discountTotal)}</span>
                </div>
              )}

              {taxes > 0 && (
                <div className="flex justify-between text-zinc-450 text-[10px]">
                  <span>Ajustes / Taxa Extra</span>
                  <span className="font-mono">+{formatBRL(taxes)}</span>
                </div>
              )}

              <div className="flex justify-between items-center font-display font-extrabold text-sm border-t border-zinc-200 dark:border-zinc-800 pt-2" style={{ color: userProfile?.quoteColor || '#f97316' }}>
                <span>Valor Total</span>
                <span className="font-display font-bold font-mono py-1 px-3 bg-zinc-50 dark:bg-zinc-900 border rounded-xl">{formatBRL(total)}</span>
              </div>
            </div>

            {/* Validity Mock */}
            <div className="mt-5 border-t border-dashed border-zinc-200 dark:border-zinc-800 pt-3 text-[8px] text-zinc-400 flex justify-between">
              <span>Validade: {validValueDays} dias (Até {getValidityDateStr()})</span>
              <span>Aprovável pelo telefone</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
