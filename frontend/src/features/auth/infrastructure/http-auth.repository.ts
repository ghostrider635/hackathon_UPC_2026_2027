import { http } from '@/core/infrastructure/http-client';
import { getDeviceId, tokenStore } from '@/core/infrastructure/token-store';
import { parseDto } from '@/core/infrastructure/validate';
import type { AuthSession, Credentials, Registration, User } from '../domain/entities/user';
import type { AuthRepository } from '../domain/repositories/auth.repository';
import { LoginResponseDtoSchema, UserDtoSchema, type LoginRequestDto } from './dto/auth.dto';
import { toAuthSession, toRegisterRequest, toUser } from './mappers/auth.mapper';

export class HttpAuthRepository implements AuthRepository {
  async login(c: Credentials): Promise<AuthSession> {
    const body: LoginRequestDto = { username: c.username, password: c.password, device_id: getDeviceId() };
    const { data } = await http().post<unknown>('/api/auth/login', body);
    const dto = parseDto(LoginResponseDtoSchema, data, 'POST /api/auth/login');
    tokenStore.set(dto.token);
    return toAuthSession(dto);
  }

  async register(r: Registration): Promise<User> {
    const { data } = await http().post<unknown>('/api/auth/register', toRegisterRequest(r));
    return toUser(parseDto(UserDtoSchema, data, 'POST /api/auth/register'));
  }

  async logout(): Promise<void> {
    try {
      await http().post('/api/auth/logout');
    } finally {
      tokenStore.clear();
    }
  }

  async me(): Promise<User> {
    const { data } = await http().get<unknown>('/api/auth/me');
    return toUser(parseDto(UserDtoSchema, data, 'GET /api/auth/me'));
  }

  hasStoredSession(): boolean {
    return tokenStore.get() !== null;
  }
}
