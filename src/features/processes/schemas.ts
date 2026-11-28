import { z } from 'zod';

export const processFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'El título del proceso debe tener al menos 2 caracteres.')
    .max(200, 'El título no puede superar 200 caracteres.'),
  category: z.string().trim().min(2, 'Selecciona una categoría.').max(80),
  summary: z
    .string()
    .trim()
    .min(5, 'Agrega un resumen claro del propósito del proceso.')
    .max(2000),
  stepsText: z.string().trim().min(3, 'Registra al menos un paso del procedimiento.'),
  ownerId: z.string().optional().transform((val) => (val && val.trim() ? val.trim() : null)),
  status: z.enum(['draft', 'active', 'deprecated']),
  version: z.coerce
    .number()
    .int('La versión debe ser un número entero.')
    .min(1, 'La versión mínima es 1.')
    .max(999),
});
