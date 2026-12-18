import type { AuthSession, Registration, User } from '../../domain/entities/user';
import type { LoginResponseDto, RegisterRequestDto, UserDto } from '../dto/auth.dto';

export function toUser(dto: UserDto): User {
  return {
    id: dto.id,
    fullName: dto.full_name,
    email: dto.email,
    username: dto.username,
    role: dto.role,
    status: dto.status,
    country: dto.country ?? 'RD Congo',
    city: dto.city ?? null,
  };
}

export function toAuthSession(dto: LoginResponseDto): AuthSession {
  return { sessionId: dto.session_id, expiresAt: new Date(dto.expires_at), user: toUser(dto.user) };
}

export function toRegisterRequest(r: Registration): RegisterRequestDto {
  return { full_name: r.fullName, email: r.email, username: r.username, password: r.password };
}
