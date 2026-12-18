import { z } from 'zod';
import { zDisplayText } from '@/core/application/validation';

export const UserDtoSchema = z.object({
  id: z.string(),
  full_name: zDisplayText(),
  email: z.string(),
  username: z.string(),
  role: z.enum(['CLIENT', 'ADMIN']),
  status: z.enum(['ACTIVE', 'DISABLED']),
  country: zDisplayText().nullish(),
  city: zDisplayText().nullish(),
});
export type UserDto = z.infer<typeof UserDtoSchema>;

export const LoginResponseDtoSchema = z.object({
  token: z.string().min(16),
  session_id: z.string(),
  expires_at: z.string(),
  user: UserDtoSchema,
});
export type LoginResponseDto = z.infer<typeof LoginResponseDtoSchema>;

export interface LoginRequestDto {
  username: string;
  password: string;
  device_id: string;
}

export interface RegisterRequestDto {
  full_name: string;
  email: string;
  username: string;
  password: string;
}
