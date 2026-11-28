import { z } from 'zod';

export const uploadDocumentMetadataSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'El título del documento debe tener al menos 2 caracteres.')
    .max(240, 'El título no puede superar 240 caracteres.'),
  category: z.string().trim().min(2, 'Selecciona una categoría.'),
  tagsInput: z.string().trim().max(300).optional(),
  sourceId: z.string().uuid().nullable().optional(),
});

export const updateDocumentMetadataSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'El título debe tener al menos 2 caracteres.')
    .max(240, 'El título no puede superar 240 caracteres.'),
  category: z.string().trim().min(2, 'Selecciona una categoría.').nullable(),
  tagsInput: z.string().trim().max(300).optional(),
});

export const createConnectedSourceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'El nombre de la fuente debe tener al menos 2 caracteres.')
    .max(120, 'El nombre no puede superar 120 caracteres.'),
  sourceType: z.enum([
    'manual_upload',
    'mycelium_graph',
    'notion',
    'google_drive',
    'slack',
    'custom',
  ]),
  description: z.string().trim().max(240).optional(),
});

export function parseTagsInput(raw: string | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of raw.split(',')) {
    const clean = part.trim().toLowerCase().slice(0, 40);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      tags.push(clean);
    }
  }
  return tags.slice(0, 12);
}
