// Registro dos aparelhos que recebem push (app Android). Só o servidor grava em
// orkto_push_devices; o app chama POST/DELETE /api/push/devices com o token do Firebase.
import { z } from 'zod';

export const pushDeviceSchema = z.object({
  token: z.string().trim().min(20).max(4096).regex(/^[A-Za-z0-9_:\-.]+$/),
  platform: z.literal('android').default('android'),
  appVersion: z.string().trim().max(40).optional().nullable(),
});

export type PushDeviceInput = z.infer<typeof pushDeviceSchema>;

/** Linha gravada: um token pertence a uma pessoa (trocar de conta move o aparelho). */
export function pushDeviceRow(userId: string, input: PushDeviceInput, now = new Date()) {
  return {
    token: input.token,
    user_id: userId,
    platform: input.platform,
    app_version: input.appVersion ?? null,
    last_seen_at: now.toISOString(),
  };
}
