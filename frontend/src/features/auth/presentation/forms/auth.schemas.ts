import { z } from 'zod';
import { zEmail, zPassword, zPersonName, zUsername } from '@/core/application/validation';
import { isAcceptablePassword } from '../../domain/rules/password-strength';

export const loginSchema = z.object({
  username: zUsername('Identifiant trop court'),
  password: zPassword(),
});
export type LoginForm = z.infer<typeof loginSchema>;

export const registerSchema = z
  .object({
    fullName: zPersonName(),
    email: zEmail(),
    username: zUsername('Au moins 3 caractères'),
    password: zPassword().refine(
      isAcceptablePassword,
      '10 caractères minimum, avec majuscule, minuscule et chiffre',
    ),
    confirm: z.string(),
    terms: z.literal(true, { errorMap: () => ({ message: 'Vous devez accepter les conditions' }) }),
  })
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    message: 'Les mots de passe ne correspondent pas',
  });
export type RegisterForm = z.infer<typeof registerSchema>;
