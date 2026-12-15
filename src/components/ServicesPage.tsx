import {useModalFocus} from '../product/ui/use-modal-focus';
import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Briefcase, 
  Search, 
  Plus, 
  Trash2, 
  Pencil, 
  Check, 
  X, 
  Folder, 
  DollarSign, 
  Layers,
  HelpCircle,
  TrendingUp,
  AlertCircle
} from 'lucide-react';
import { SavedService, Timestamp } from '../types';
import { formatBRL, formatCurrency } from '../utils/format';
import { missingKitItems, shouldOfferKit } from '../product/kits/ar-condicionado';

interface ServicesPageProps {
  services: SavedService[];
  userId: string;
  profession?: string;
  onPrepareWithWia?: (message: string) => void;
  onServiceAdded: (service: SavedService) => Promise<void> | void;
  onServiceUpdated: (service: SavedService) => Promise<void> | void;
  onServiceDeleted: (serviceId: string) => Promise<void> | void;
}

export default function ServicesPage({ 
  services,
  profession,
  onPrepareWithWia,
  userId, 
  onServiceAdded, 
  onServiceUpdated, 
  onServiceDeleted 
}: ServicesPageProps) {
  const categories = Array.from(new Set(['Serviços', 'Produtos', 'Outros', ...services.map(item => item.category).filter(Boolean)]));
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isAddOpen, setIsAddOpen] = useState(false);

  // Form States for creation
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [unitPrice, setUnitPrice] = useState<number>(0);
  const [category, setCategory] = useState('Serviços');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [writeError, setWriteError] = useState('');
  const formRef=useRef<HTMLDivElement>(null);
  useModalFocus(isAddOpen,()=>{if(!isSubmitting)setIsAddOpen(false);},formRef);

  const [kitAdding, setKitAdding] = useState(false);
  const [kitMessage, setKitMessage] = useState('');
  const kitItems = missingKitItems(services.map(item => item.name));
  const offerKit = shouldOfferKit(profession, services.map(item => item.name));

  // Adiciona um item por vez pela mesma rota do formulário; o que já existe com o mesmo nome é pulado.
  const handleAddKit = async () => {
    setKitAdding(true);
    setWriteError('');
    setKitMessage('');
    let added = 0;
    try {
      for (const item of kitItems) {
        await onServiceAdded({
          id: 'sv_' + Math.random().toString(36).substring(2, 9),
          userId,
          name: item.name,
          description: item.description,
          unitPrice: item.unitPrice,
          category: item.category,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
        });
        added += 1;
      }
      setKitMessage(`${added} serviços de ar-condicionado adicionados. Toque no preço de cada um para ajustar.`);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Não foi possível salvar o kit.';
      setWriteError(added > 0 ? `${added} serviços foram salvos antes do erro. ${reason}` : reason);
    } finally {
      setKitAdding(false);
    }
  };

  // Quick Inline Editing State (lets users change prices instantly on the list!)
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);
  const [inlinePriceValue, setInlinePriceValue] = useState<string>('');

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSubmitting(true);
    setWriteError('');
    try {
      const serviceId = 'sv_' + Math.random().toString(36).substring(2, 9);
      const newService: SavedService = {
        id: serviceId,
        userId,
        name,
        description,
        unitPrice: Number(unitPrice) || 0,
        category,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now()
      };

      await onServiceAdded(newService);
      setIsAddOpen(false);
      // Reset form
      setName('');
      setDescription('');
      setUnitPrice(0);
      setCategory('Serviços');
    } catch (err) {
      setWriteError(err instanceof Error ? err.message : 'Não foi possível salvar o item do catálogo.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartInlineEdit = (service: SavedService) => {
    setInlineEditingId(service.id);
    setInlinePriceValue(service.unitPrice.toString());
  };

  const handleSaveInlinePrice = async (service: SavedService) => {
    const updatedPrice = parseFloat(inlinePriceValue);
    if (isNaN(updatedPrice) || updatedPrice < 0) return;

    try {
      await onServiceUpdated({ ...service, unitPrice: updatedPrice, updatedAt: Timestamp.now() });
    } catch (err) {
      setWriteError(err instanceof Error ? err.message : 'Não foi possível atualizar o preço.');
    } finally {
      setInlineEditingId(null);
    }
  };

  const handleDeleteService = async (serviceId: string) => {
    if (!window.confirm('Arquivar este serviço? Ele deixará de aparecer no catálogo ativo, mas referências e histórico serão preservados.')) return;
    try {
      setWriteError('');
      await onServiceDeleted(serviceId);
    } catch (err) {
      setWriteError(err instanceof Error ? err.message : 'Não foi possível arquivar o serviço.');
    }
  };

  const filteredServices = services.filter(service => {
    const matchesSearch = service.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          (service.description && service.description.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesCategory = selectedCategory === 'all' || service.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      {/* Header Panel */}
      <header className="mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-extrabold tracking-tight text-zinc-900 dark:text-white">
            Catálogo da empresa
          </h1>
          <p className="text-zinc-500 dark:text-zinc-400 text-sm">
            Organize os serviços, produtos e preços usados nas suas propostas.
          </p>
        </div>

        <button
          onClick={() => setIsAddOpen(true)}
          className="flex items-center justify-center gap-2 px-5 py-3 bg-orange-500 hover:bg-orange-600 text-white rounded-2xl text-sm font-bold transition-all shadow-md shadow-orange-500/10 active:scale-95"
        >
          <Plus className="w-5 h-5" />
          Adicionar item
        </button>
      </header>
      {writeError && <p role="alert" className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">{writeError}</p>}

      {kitMessage && <p role="status" className="mb-4 rounded-xl border border-green-500/30 bg-green-500/10 px-3 py-2 text-xs text-green-700 dark:text-green-300">{kitMessage}</p>}
      {offerKit && <section aria-labelledby="kit-ar-title" className="mb-5 rounded-2xl border p-4 orkto-product-border">
        <h2 id="kit-ar-title" className="text-sm font-semibold">Kit pronto de ar-condicionado</h2>
        <p className="mt-1 max-w-xl text-sm orkto-product-muted">Adiciona {kitItems.length} serviços com preço sugerido para começar. Confira cada preço antes de mandar o primeiro orçamento.</p>
        <ul className="mt-3 grid gap-1 text-xs orkto-product-muted sm:grid-cols-2">{kitItems.map(item => <li key={item.name} className="flex justify-between gap-3"><span>{item.name}</span><span className="font-mono">{formatBRL(item.unitPrice)}</span></li>)}</ul>
        <button type="button" disabled={kitAdding} onClick={handleAddKit} className="mt-3 min-h-11 rounded-full bg-orange-500 px-4 text-sm font-bold text-white disabled:opacity-60">{kitAdding ? 'Adicionando…' : 'Adicionar kit'}</button>
      </section>}
      {onPrepareWithWia && <section className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 orkto-product-border"><p className="max-w-xl text-sm orkto-product-muted">Precisa organizar uma oferta? Peça uma sugestão à WIA e revise os dados antes de cadastrar.</p><button type="button" className="min-h-11 rounded-full border px-4 orkto-product-border" onClick={() => onPrepareWithWia('Ajude a organizar uma oferta para o catálogo da minha empresa. Pergunte quais serviços ou produtos vendo, o escopo e os preços aprovados. Não invente valores nem confirme cadastros que não foram salvos.')}>Organizar com a WIA</button></section>}
      {/* Filter and Search Layout columns split */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Category Filters (Left on desktop) */}
        <div className="hidden lg:block lg:col-span-1 space-y-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-sm">
          <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest px-1 mb-4 flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-orange-500" />
            Filtrar Categorias
          </h3>
          <button
            onClick={() => setSelectedCategory('all')}
            className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-between ${selectedCategory === 'all' ? 'bg-orange-500 text-white shadow-md shadow-orange-505/10' : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'}`}
          >
            <span>Todas as Categorias</span>
            <span className="font-mono text-[9px] bg-white/15 px-1.5 py-0.5 rounded-md font-bold">{services.length}</span>
          </button>
          
          <div className="border-t border-zinc-100 dark:border-zinc-800/80 pt-2 space-y-1">
            {categories.map(cat => {
              const count = services.filter(s => s.category === cat).length;
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-between ${selectedCategory === cat ? 'bg-orange-500 text-white shadow-md' : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-850'}`}
                >
                  <span className="truncate">{cat}</span>
                  <span className="font-mono text-[9px] bg-zinc-100 dark:bg-zinc-800 text-zinc-550 dark:text-zinc-400 px-1.5 py-0.5 rounded-md font-bold group-hover:bg-orange-500 group-hover:text-white">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Catalog templates listing (Right side) - 3 cols */}
        <div className="lg:col-span-3 space-y-4">
          <div className="space-y-2 lg:hidden"><label htmlFor="catalog-category-mobile" className="block text-sm font-semibold">Filtrar categoria</label><select id="catalog-category-mobile" value={selectedCategory} onChange={event=>setSelectedCategory(event.target.value)} className="min-h-11 w-full rounded-xl border px-3 py-2 orkto-product-control orkto-product-border"><option value="all">Todas as categorias ({services.length})</option>{categories.map(cat=><option key={cat} value={cat}>{cat} ({services.filter(item=>item.category===cat).length})</option>)}</select></div>
          <div className="relative">
            <Search className="w-5 h-5 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Buscar itens no catálogo"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar item por nome ou descrição…"
              className="w-full pl-12 pr-4 py-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all font-medium dark:text-white"
            />
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-xl">
            {filteredServices.length === 0 ? (
              <div className="p-16 text-center">
                <div className="w-16 h-16 bg-zinc-50 dark:bg-zinc-800 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Briefcase className="w-8 h-8 text-zinc-300 dark:text-zinc-650" />
                </div>
                <p className="text-zinc-500 dark:text-zinc-400 font-bold mb-1">Nenhum item encontrado</p>
                <button
                  onClick={() => setIsAddOpen(true)}
                  className="text-xs text-orange-500 hover:underline font-bold mt-2"
                >
                  Adicionar primeiro item
                </button>
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {filteredServices.map(service => (
                  <div 
                    key={service.id} 
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-zinc-50/50 dark:hover:bg-zinc-800/10 transition-all group"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        <span className="text-[9px] font-bold text-orange-600 dark:text-orange-400 px-2 py-0.5 bg-orange-50 dark:bg-orange-500/10 rounded-md border border-orange-100 dark:border-orange-500/20 font-sans uppercase">
                          {service.category}
                        </span>
                      </div>
                      <h4 className="font-extrabold text-sm sm:text-base text-zinc-900 dark:text-white">{service.name}</h4>
                      {service.description && (
                        <p className="text-xs text-zinc-400 font-medium mt-1">{service.description}</p>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-6 border-t border-zinc-100 dark:border-zinc-800 sm:border-0 pt-3 sm:pt-0">
                      {/* Interactive inline editing for quick price adjustment */}
                      <div className="text-right">
                        {inlineEditingId === service.id ? (
                          <div className="flex items-center gap-1">
                            <span className="text-xs font-mono font-bold text-zinc-400">R$</span>
                            <input
                              type="number"
                              step="0.01"
                              value={inlinePriceValue}
                              onChange={(e) => setInlinePriceValue(e.target.value)}
                              className="w-20 px-2 py-1 border border-orange-500 bg-white dark:bg-zinc-950 font-bold font-mono text-xs rounded-lg focus:outline-none dark:text-white"
                              autoFocus
                            />
                            <button
                              onClick={() => handleSaveInlinePrice(service)}
                              className="p-1 text-green-500 hover:bg-green-50 dark:hover:bg-green-950/20 rounded-lg transition-colors"
                              title="Salvar preço"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setInlineEditingId(null)}
                              className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-955/20 rounded-lg transition-colors"
                              title="Cancelar"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="cursor-pointer" onClick={() => handleStartInlineEdit(service)}>
                            <p className="text-emerald-600 font-display font-bold text-base sm:text-lg font-mono">
                              {formatBRL(service.unitPrice)}
                            </p>
                            <p className="text-[10px] text-zinc-400 font-medium leading-none hover:underline flex items-center gap-0.5 justify-end mt-0.5">
                              <Pencil className="w-2.5 h-2.5" /> Clique para editar
                            </p>
                          </div>
                        )}
                      </div>

                      <button
                        onClick={() => handleDeleteService(service.id)}
                        className="p-2 text-zinc-400 hover:text-red-500 rounded-xl hover:bg-red-50 dark:hover:bg-red-950/10 lg:opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                        title="Remover Serviço"
                      >
                        <Trash2 className="w-4.5 h-4.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Creational Dialog modal */}
      <AnimatePresence>
        {isAddOpen && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-zinc-950/60 backdrop-blur-sm" onClick={() => setIsAddOpen(false)} />
            <motion.div
              ref={formRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-labelledby="service-model-dialog-title"
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="orkto-scroll-dialog relative w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 shadow-2xl overflow-hidden outline-none"
            >
              <div className="flex justify-between items-center mb-6">
                <h3 id="service-model-dialog-title" className="text-xl font-bold font-display text-zinc-900 dark:text-white">Adicionar item</h3>
                <button type="button" aria-label="Fechar cadastro de modelo" onClick={() => setIsAddOpen(false)} className="p-1 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-450"><X className="w-5 h-5" /></button>
              </div>

              <form onSubmit={handleCreateService} className="space-y-4">
                <div>
                  <label htmlFor="service-model-name" className="block text-xs font-bold orkto-product-muted uppercase tracking-wider mb-1.5">Nome do produto ou serviço *</label>
                  <input
                    id="service-model-name" data-autofocus="true"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Consultoria Estratégica de Marca ou Desenvolvimento Web"
                    className="w-full px-4 py-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-orange-500"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="service-model-description" className="block text-xs font-bold orkto-product-muted uppercase tracking-wider mb-1.5">Descrição do item</label>
                  <input
                    id="service-model-description"
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Ex: Inclui manual de marca completo, vetores e manual de tom de voz"
                    className="w-full px-4 py-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-sm focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="service-model-category" className="block text-xs font-bold orkto-product-muted uppercase tracking-wider mb-1.5">Categoria *</label>
                    <select
                      id="service-model-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full px-4 py-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-sm focus:outline-none"
                    >
                      {categories.map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="service-model-price" className="block text-xs font-bold orkto-product-muted uppercase tracking-wider mb-1.5">Preço Base (R$) *</label>
                    <input
                      id="service-model-price"
                      type="number"
                      step="0.01"
                      min="0"
                      value={unitPrice || ''}
                      onChange={(e) => setUnitPrice(parseFloat(e.target.value) || 0)}
                      placeholder="0,00"
                      className="w-full px-4 py-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-sm focus:outline-none text-right font-mono text-zinc-900 dark:text-white"
                      required
                    />
                  </div>
                </div>

                <div className="pt-4 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setIsAddOpen(false)}
                    className="flex-1 py-3.5 bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-white rounded-xl text-xs font-bold"
                  >
                    Mudar de Ideia
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 py-3.5 bg-orange-500 hover:bg-orange-600 font-bold text-xs text-white rounded-xl flex justify-center items-center gap-1.5"
                  >
                    Salvar item
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
