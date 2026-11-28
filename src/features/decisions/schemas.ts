import { z } from 'zod';

export const decisionFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'El título de la decisión debe tener al menos 2 caracteres.')
    .max(200, 'El título no puede superar 200 caracteres.'),
  description: z
    .string()
    .trim()
    .min(5, 'Describe brevemente qué se decidió (mínimo 5 caracteres).')
    .max(3000),
  decisionDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Selecciona una fecha válida.'),
  rationale: z
    .string()
    .trim()
    .min(5, 'Documenta el motivo o contexto de la decisión (mínimo 5 caracteres).')
    .max(3000),
  expectedOutcome: z.string().trim().max(2000).optional(),
  projectId: z.string().optional().transform((val) => (val && val.trim() ? val.trim() : null)),
  ownerId: z.string().optional().transform((val) => (val && val.trim() ? val.trim() : null)),
  status: z.enum(['proposed', 'approved', 'superseded', 'reverted']),
});
