import { getDeviceId, tokenStore } from '@/core/infrastructure/token-store';
import { parseDto } from '@/core/infrastructure/validate';
import { mockApi } from '@/mocks';
import type { AuthSession, Credentials, Registration, User } from '../domain/entities/user';
import type { AuthRepository } from '../domain/repositories/auth.repository';
import { LoginResponseDtoSchema, UserDtoSchema } from './dto/auth.dto';
import { toAuthSession, toRegisterRequest, toUser } from './mappers/auth.mapper';

export class MockAuthRepository implements AuthRepository {
  async login(c: Credentials): Promise<AuthSession> {
    const data: unknown = await mockApi.auth.login({
      username: c.username,
      password: c.password,
      device_id: getDeviceId(),
    });
    const dto = parseDto(LoginResponseDtoSchema, data, 'mock login');
    tokenStore.set(dto.token);
    return toAuthSession(dto);
  }

  async register(r: Registration): Promise<User> {
    const data: unknown = await mockApi.auth.register(toRegisterRequest(r));
    return toUser(parseDto(UserDtoSchema, data, 'mock register'));
  }

  async logout(): Promise<void> {
    try {
      await mockApi.auth.logout();
    } finally {
      tokenStore.clear();
    }
  }

  async me(): Promise<User> {
    const data: unknown = await mockApi.auth.me();
    return toUser(parseDto(UserDtoSchema, data, 'mock me'));
  }

  hasStoredSession(): boolean {
    return tokenStore.get() !== null;
  }
}
