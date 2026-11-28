import { z } from 'zod';

export const profileSettingsSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'El nombre completo debe tener al menos 2 caracteres.')
    .max(120, 'El nombre completo no puede superar 120 caracteres.'),
  jobTitle: z.string().trim().max(120, 'El cargo no puede superar 120 caracteres.').optional(),
  department: z
    .string()
    .trim()
    .max(120, 'El departamento no puede superar 120 caracteres.')
    .optional(),
});

export const organizationSettingsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'El nombre de la organización debe tener al menos 2 caracteres.')
    .max(120, 'El nombre no puede superar 120 caracteres.'),
  companySize: z
    .enum(['1-10', '11-50', '51-200', '201-500', '500+'])
    .nullable(),
  industry: z.string().trim().max(120, 'El sector no puede superar 120 caracteres.').optional(),
});

export const inviteMemberSchema = z.object({
  email: z.string().trim().email('Ingresa un correo corporativo válido.'),
  role: z.enum(['admin', 'member', 'viewer'], {
    errorMap: () => ({ message: 'Selecciona un rol válido para la invitación.' }),
  }),
  department: z
    .string()
    .trim()
    .min(2, 'Selecciona el departamento al que pertenecerá el miembro.')
    .max(120, 'El departamento no puede superar 120 caracteres.'),
  jobTitle: z
    .string()
    .trim()
    .min(2, 'Indica el cargo o función que desempeñará este miembro.')
    .max(120, 'El cargo no puede superar 120 caracteres.'),
});

export const changePasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, 'La nueva contraseña debe tener al menos 8 caracteres.')
      .regex(/[A-Za-z]/, 'Debe incluir al menos una letra.')
      .regex(/[0-9]/, 'Debe incluir al menos un número.'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Las contraseñas no coinciden.',
  });
