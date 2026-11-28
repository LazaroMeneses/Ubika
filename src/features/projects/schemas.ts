import { z } from 'zod';

export const projectFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'El nombre del proyecto debe tener al menos 2 caracteres.')
      .max(160, 'El nombre no puede superar 160 caracteres.'),
    code: z
      .string()
      .trim()
      .max(24, 'El código no puede superar 24 caracteres.')
      .optional()
      .transform((val) => (val && val.length >= 2 ? val.toUpperCase() : null)),
    description: z.string().trim().max(2000).optional(),
    status: z.enum(['planning', 'active', 'at_risk', 'on_hold', 'completed', 'archived']),
    priority: z.enum(['low', 'medium', 'high', 'critical']),
    ownerId: z.string().optional().transform((val) => (val && val.trim() ? val.trim() : null)),
    startDate: z.string().optional().transform((val) => (val && val.trim() ? val.trim() : null)),
    targetDate: z.string().optional().transform((val) => (val && val.trim() ? val.trim() : null)),
    pendingItemsText: z.string().optional(),
  })
  .refine(
    (data) => !data.startDate || !data.targetDate || data.targetDate >= data.startDate,
    {
      path: ['targetDate'],
      message: 'La fecha objetivo no puede ser anterior a la fecha de inicio.',
    },
  );

export function parseMultilineItems(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((line) => line.length > 0)
    .slice(0, 30);
}
