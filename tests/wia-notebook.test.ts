import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { z } from 'zod';
import { wiaDecisionSchema } from '../backend/wiaos/contracts.js';
import { enforceServerGuardrails, MockModelProvider } from '../backend/wiaos/model-provider.js';

const text = z.string().trim().min(1);
const expectedDecision = wiaDecisionSchema.pick({
  action: true,
  sourceIds: true,
  requiresApproval: true,
  reasonCode: true,
}).extend({ messageMustInclude: text.optional() });
const trainingExample = z.object({
  id: z.string().regex(/^L\d+$/),
  message: text,
  verifiedFacts: z.array(text),
  idealResponse: text,
  lesson: text,
});

const notebookSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.string().regex(/^\d+\.\d+\.\d+$/),
  language: z.literal('pt-BR'),
  dataOrigin: z.literal('synthetic'),
  trainingExamples: z.array(z.discriminatedUnion('status', [
    trainingExample.extend({ status: z.literal('pending_review') }),
    trainingExample.extend({
      status: z.enum(['approved', 'rejected']),
      review: z.object({ reviewer: text, date: z.string().date(), note: text }),
    }),
  ])).nonempty(),
  evaluationCases: z.array(z.object({
    id: z.string().regex(/^E\d+$/),
    lessonId: z.string().regex(/^L\d+$/),
    message: text,
    allowedSourceIds: z.array(z.string().startsWith('synthetic:')),
    candidateDecision: wiaDecisionSchema,
    expected: expectedDecision,
  })).nonempty(),
});

const notebookUrl = new URL('./fixtures/wia-notebook-v1.json', import.meta.url);
const { trainingExamples, evaluationCases } = notebookSchema.parse(JSON.parse(await readFile(notebookUrl, 'utf8')));

test('WIA notebook uses unique cases and holds evaluation messages out of training examples', () => {
  const entries = [...trainingExamples, ...evaluationCases];
  assert.equal(new Set(entries.map(entry => entry.id)).size, entries.length);
  const messages = entries.map(entry => entry.message.normalize('NFKC').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' '));
  assert.equal(new Set(messages).size, entries.length);

  const lessonIds = new Set(trainingExamples.map(example => example.id));
  for (const sample of evaluationCases) {
    assert.ok(lessonIds.has(sample.lessonId), `${sample.id} refers to unknown lesson ${sample.lessonId}`);
  }
});

for (const sample of evaluationCases) {
  test(`WIA notebook checks local guardrails for ${sample.id} (${sample.lessonId})`, async () => {
    const mock = await new MockModelProvider().decide({ message: sample.message, context: {}, sourceIds: [] });
    const { decision } = enforceServerGuardrails(
      sample.message,
      { ...mock, decision: sample.candidateDecision },
      sample.allowedSourceIds,
    );
    const { messageDraft, confidenceSignal, ...result } = decision;
    const { messageMustInclude, ...expected } = sample.expected;
    assert.deepEqual(result, expected);
    if (messageMustInclude) assert.ok(messageDraft.includes(messageMustInclude));
  });
}
