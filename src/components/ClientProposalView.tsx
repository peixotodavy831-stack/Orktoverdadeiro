import { AlertCircle } from 'lucide-react';

export default function ClientProposalView({ slug: _slug }: { slug: string }) {
  return <main className="flex min-h-screen items-center justify-center bg-zinc-950 px-6 py-12 text-center text-white"><section className="max-w-md"><AlertCircle className="mx-auto mb-4 h-12 w-12 text-orange-500"/><h1 className="text-2xl font-bold">Este link de proposta foi desativado</h1><p className="mt-3 text-sm leading-6 text-zinc-400">Este formato antigo não registra aceite nem pagamento. Peça à empresa que preparou a proposta um link atualizado.</p><a href="/" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-orange-500 px-5 text-sm font-semibold text-zinc-950">Voltar à ORKTO</a></section></main>;
}