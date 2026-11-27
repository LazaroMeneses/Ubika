import { z } from 'zod';

export const createOrganizationStep1Schema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Ingresa tu nombre completo.')
    .max(120, 'El nombre no puede superar 120 caracteres.'),
  companyName: z
    .string()
    .trim()
    .min(2, 'Ingresa el nombre de la empresa.')
    .max(120, 'El nombre de la empresa no puede superar 120 caracteres.'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, 'El identificador debe tener al menos 2 caracteres.')
    .max(80, 'El identificador no puede superar 80 caracteres.')
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      'Usa solo minúsculas, números y guiones (ej. acme-operaciones).',
    ),
  companySize: z.enum(['1-10', '11-50', '51-200', '201-500', '500+'], {
    errorMap: () => ({ message: 'Selecciona el tamaño de tu organización.' }),
  }),
  industry: z.string().trim().max(120).optional(),
  department: z.string().trim().min(2, 'Selecciona tu área o departamento.'),
  jobTitle: z
    .string()
    .trim()
    .min(2, 'Indica tu rol dentro de la empresa.')
    .max(120, 'El rol no puede superar 120 caracteres.'),
});

export const createOrganizationStep2Schema = z.object({
  painPoints: z
    .array(z.string().min(1))
    .min(1, 'Selecciona al menos un reto actual de información.'),
  knowledgeSources: z
    .array(z.string().min(1))
    .min(1, 'Selecciona al menos una fuente de conocimiento utilizada.'),
});

export const createOrganizationStep3Schema = z.object({
  goals: z
    .array(z.string().min(1))
    .min(1, 'Selecciona al menos un objetivo para UBIKA.'),
  additionalNotes: z.string().trim().max(600).optional(),
});

export const createOrganizationOnboardingSchema = createOrganizationStep1Schema
  .merge(createOrganizationStep2Schema)
  .merge(createOrganizationStep3Schema);

export const joinOrganizationSchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .min(8, 'Ingresa un código de invitación válido.'),
  fullName: z.string().trim().min(2, 'Ingresa tu nombre completo.').max(120),
  department: z.string().trim().min(2, 'Selecciona tu área o departamento.'),
  jobTitle: z.string().trim().min(2, 'Indica tu rol dentro de la empresa.').max(120),
});

export type CreateOrganizationOnboardingForm = z.infer<
  typeof createOrganizationOnboardingSchema
>;
export type JoinOrganizationForm = z.infer<typeof joinOrganizationSchema>;
