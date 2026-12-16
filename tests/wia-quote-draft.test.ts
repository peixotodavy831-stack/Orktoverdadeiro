import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildQuoteDraftPrompt, draftQuoteWithGemini, finalizeQuoteDraft, quoteDraftRequestSchema,
  quoteDrafterConfiguration, QuoteDraftError } from '../backend/wiaos/quote-drafter.js';

const catalog = [{ id: 'svc-embreagem', name: 'Troca de embreagem', description: 'Mão de obra', unitPrice: 450 }];

const modelOutput = {
  clientName: 'Carlos Souza', clientPhone: '', title: 'Troca de embreagem - Gol 2015',
  items: [
    { catalogItemId: 'svc-embreagem', name: 'Embreagem', description: '', quantity: 1, unitPrice: 9999 },
    { catalogItemId: null, name: 'Kit embreagem', description: 'Peça', quantity: 1, unitPrice: 780.456 },
    { catalogItemId: 'id-inventado', name: 'Alinhamento', description: '', quantity: 0.5, unitPrice: 0 },
  ],
  notes: 'Garantia de 90 dias.', validValueDays: 10, paymentInstructions: 'Pix', whatsappMessage: 'Olá Carlos!',
  missingInfo: [], transcript: '',
};

test('catalog prices always win and unknown catalog ids are dropped', () => {
  const draft = finalizeQuoteDraft(modelOutput, { catalog, pricePolicy: 'suggest',
    knownClients: [{ name: 'carlos souza', phone: '(61) 99999-0000' }] });
  assert.equal(draft.items[0].unitPrice, 450);
  assert.equal(draft.items[0].priceSource, 'catalog');
  assert.equal(draft.items[0].name, 'Troca de embreagem');
  assert.equal(draft.items[1].unitPrice, 780.46);
  assert.equal(draft.items[1].priceSource, 'suggested');
  assert.equal(draft.items[2].catalogItemId, undefined);
  assert.equal(draft.items[2].priceSource, 'missing');
  assert.equal(draft.items[2].quantity, 1);
  assert.ok(draft.missingInfo.includes('Preço de Alinhamento'));
  assert.equal(draft.clientPhone, '(61) 99999-0000');
  assert.equal(draft.total, 1230.46);
});

test('catalog_only policy never keeps a model-invented price', () => {
  const draft = finalizeQuoteDraft(modelOutput, { catalog, pricePolicy: 'catalog_only' });
  assert.equal(draft.items[1].unitPrice, 0);
  assert.equal(draft.items[1].priceSource, 'missing');
  assert.equal(draft.total, 450);
  assert.match(buildQuoteDraftPrompt({ catalog, pricePolicy: 'catalog_only' }), /unitPrice 0/);
});

test('configuration requires a Gemini key and can be switched off', () => {
  assert.equal(quoteDrafterConfiguration({}), null);
  assert.equal(quoteDrafterConfiguration({ GEMINI_API_KEY: 'k', WIA_QUOTE_DRAFT_ENABLED: 'OFF' }), null);
  const ready = quoteDrafterConfiguration({ GEMINI_API_KEY: ' k ', WIA_QUOTE_PRICE_POLICY: 'catalog_only' });
  assert.equal(ready?.apiKey, 'k');
  assert.equal(ready?.pricePolicy, 'catalog_only');
  assert.equal(quoteDrafterConfiguration({ GEMINI_API_KEY: 'k' })?.pricePolicy, 'suggest');
});

test('request needs text or audio and rejects non-audio files', () => {
  assert.equal(quoteDraftRequestSchema.safeParse({}).success, false);
  assert.equal(quoteDraftRequestSchema.safeParse({ text: 'Trocar embreagem do Gol' }).success, true);
  assert.equal(quoteDraftRequestSchema.safeParse({ audio: { mimeType: 'audio/webm;codecs=opus', base64: 'QUJDREVGR0hJSktMTU5PUA==' } }).success, true);
  assert.equal(quoteDraftRequestSchema.safeParse({ audio: { mimeType: 'application/pdf', base64: 'QUJDREVGR0hJSktMTU5PUA==' } }).success, false);
});

test('Gemini call sends audio inline and the catalog in the system prompt', async () => {
  let sent: any;
  const fake = (async (_url: string, init: RequestInit) => {
    sent = JSON.parse(String(init.body));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(modelOutput) }] } }] }), { status: 200 });
  }) as typeof fetch;
  const draft = await draftQuoteWithGemini({ text: 'Gol 2015 embreagem', audio: { mimeType: 'audio/ogg', base64: 'QUJD' }, catalog, pricePolicy: 'suggest' },
    { apiKey: 'k', model: 'gemini-3.8-flash' }, fake);
  assert.equal(draft.items.length, 3);
  assert.equal(sent.contents[0].parts[2].inline_data.mime_type, 'audio/ogg');
  assert.match(sent.systemInstruction.parts[0].text, /svc-embreagem/);
  assert.equal(sent.generationConfig.responseMimeType, 'application/json');
});

test('provider failures become friendly errors', async () => {
  const limited = (async () => new Response('{}', { status: 429 })) as typeof fetch;
  await assert.rejects(draftQuoteWithGemini({ text: 'x x x', catalog, pricePolicy: 'suggest' }, { apiKey: 'k', model: 'gemini-3.8-flash' }, limited),
    (error: unknown) => error instanceof QuoteDraftError && error.status === 429);
  const garbage = (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'não é json' }] } }] }), { status: 200 })) as typeof fetch;
  await assert.rejects(draftQuoteWithGemini({ text: 'x x x', catalog, pricePolicy: 'suggest' }, { apiKey: 'k', model: 'gemini-3.8-flash' }, garbage),
    (error: unknown) => error instanceof QuoteDraftError && error.category === 'model_invalid_response');
});
