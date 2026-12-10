import { z } from 'zod';

export const wiaSaleDraftSchema = z.object({
  version:z.literal(1), customerName:z.string().trim().min(2).max(200),
  product:z.string().trim().min(2).max(180), valueCents:z.number().int().positive().max(10_000_000_000),
  stage:z.literal('negotiation'),
}).strict();
export type WiaSaleDraft = z.infer<typeof wiaSaleDraftSchema>;
export const wiaSaleConfirmationSchema = z.object({
  runId:z.string().uuid(), confirm:z.literal(true),
  customerId:z.string().uuid().optional(), phone:z.string().trim().regex(/^\+?[\d ()-]{8,24}$/).optional(),
}).strict().refine(value=>Boolean(value.customerId)!==Boolean(value.phone)
  &&(!value.phone||value.phone.replace(/\D/g,'').length>=8&&value.phone.replace(/\D/g,'').length<=15),
  {message:'Selecione um cliente ou informe o telefone com DDD.'});

/** Deliberately bounded grammar. An unmatched request stays in ordinary chat; prose never writes. */
export function parseWiaSale(message:string):WiaSaleDraft|null {
  const text=message.trim().replace(/[.!]$/,'').trim();
  // Questions, negation, conditionals and examples must not be offered as a real sale.
  const normalized=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if(/[?\n]/.test(text)||/\b(nao|nunca|exemplo|hipotetic|se ele|se ela|talvez|cancel|exclu)\b/.test(normalized))return null;
  const pattern=/^(.+?)\s+(?:vai comprar|quer comprar|comprar[aá])\s+(?:um[a]?\s+)?(.+?)\s+(?:por|de|no valor de)\s*(?:R\$\s*)?(\d[\d.,]*)\s*(?:reais)?(?:\s+de mim)?(?:[,.]?\s*(?:registre|registre essa venda|registre a venda|registre essa negoci[aã]ção|cadastre|pode registrar|anote))?$/i;
  const command=/^(?:registre|cadastre|anote)\s+(?:uma?\s+)?(?:venda|neg[oó]cio|negoci[aã]ção)\s+(?:para|com)\s+(.+?)\s*:\s*(.+?)\s+por\s*(?:R\$\s*)?(\d[\d.,]*)\s*(?:reais)?$/i;
  const match=text.match(pattern)||text.match(command);
  if(!match)return null;
  const amount=match[3];
  // pt-BR: 3400, 3.400, 3400,00 and 3.400,00. Ambiguous English decimals fail closed.
  if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(amount))return null;
  const [whole,fraction='']=amount.replace(/\./g,'').split(',');
  const parsed=wiaSaleDraftSchema.safeParse({version:1,customerName:match[1],product:match[2],
    valueCents:Number(whole)*100+Number(fraction.padEnd(2,'0')),stage:'negotiation'});
  return parsed.success?parsed.data:null;
}

export function salePreviewText(draft:WiaSaleDraft){
  const money=(draft.valueCents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  return `Vamos registrar esta negociação?\n\n**Cliente:** ${draft.customerName}\n**Produto ou serviço:** ${draft.product}\n**Valor total:** ${money}\n**Etapa:** Em negociação\n\nRevise os dados abaixo e confirme. Se o cliente ainda não estiver cadastrado, informe o telefone com DDD. O cadastro só acontece após sua confirmação.`;
}
