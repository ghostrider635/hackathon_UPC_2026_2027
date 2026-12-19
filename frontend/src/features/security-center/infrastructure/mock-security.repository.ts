import { parseDto } from '@/core/infrastructure/validate';
import { mockApi } from '@/mocks';
import type {
  ClientResponse,
  SecurityNotification,
  SimStatus,
  SystemStatus,
  UserSession,
  VerificationRequest,
} from '../domain/entities/security';
import type { SecurityRepository } from '../domain/repositories/security.repository';
import {
  NotificationListDtoSchema,
  SessionListDtoSchema,
  SimStatusDtoSchema,
  SystemStatusDtoSchema,
  VerificationDtoSchema,
  VerificationListDtoSchema,
} from './dto/security.dto';
import {
  toNotification,
  toSession,
  toSimStatus,
  toSystemStatus,
  toVerification,
} from './mappers/security.mapper';

export class MockSecurityRepository implements SecurityRepository {
  async notifications(): Promise<SecurityNotification[]> {
    const data: unknown = await mockApi.client.notifications();
    return parseDto(NotificationListDtoSchema, data, 'mock notifications').map(toNotification);
  }
  async markRead(id: string): Promise<void> {
    await mockApi.client.markRead(id);
  }
  async markAllRead(): Promise<void> {
    await mockApi.client.markAllRead();
  }
  async sessions(): Promise<UserSession[]> {
    const data: unknown = await mockApi.client.sessions();
    return parseDto(SessionListDtoSchema, data, 'mock sessions').map(toSession);
  }
  async revokeSession(id: string): Promise<void> {
    await mockApi.client.revokeSession(id);
  }
  async verifications(): Promise<VerificationRequest[]> {
    const data: unknown = await mockApi.client.verifications();
    return parseDto(VerificationListDtoSchema, data, 'mock verifications').map(toVerification);
  }
  async respond(id: string, response: ClientResponse, password: string): Promise<VerificationRequest> {
    const data: unknown = await mockApi.client.respondVerification(id, { response, password });
    return toVerification(parseDto(VerificationDtoSchema, data, 'mock respond'));
  }
  async systemStatus(): Promise<SystemStatus> {
    const data: unknown = await mockApi.system.status();
    return toSystemStatus(parseDto(SystemStatusDtoSchema, data, 'mock system status'));
  }
  async simStatus(): Promise<SimStatus | null> {
    const data: unknown = await mockApi.client.simStatus();
    return toSimStatus(parseDto(SimStatusDtoSchema, data, 'mock sim status'));
  }
}
