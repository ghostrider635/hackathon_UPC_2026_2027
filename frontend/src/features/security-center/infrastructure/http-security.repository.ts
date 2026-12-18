import { http } from '@/core/infrastructure/http-client';
import { parseDto } from '@/core/infrastructure/validate';
import type {
  ClientResponse,
  SecurityNotification,
  SystemStatus,
  UserSession,
  VerificationRequest,
} from '../domain/entities/security';
import type { SecurityRepository } from '../domain/repositories/security.repository';
import {
  NotificationListDtoSchema,
  SessionListDtoSchema,
  SystemStatusDtoSchema,
  VerificationDtoSchema,
  VerificationListDtoSchema,
  type VerificationResponseRequestDto,
} from './dto/security.dto';
import { toNotification, toSession, toSystemStatus, toVerification } from './mappers/security.mapper';

const id = (v: string) => encodeURIComponent(v);

export class HttpSecurityRepository implements SecurityRepository {
  async notifications(): Promise<SecurityNotification[]> {
    const { data } = await http().get<unknown>('/api/client/notifications');
    return parseDto(NotificationListDtoSchema, data, 'GET /api/client/notifications').map(toNotification);
  }
  async markRead(nid: string): Promise<void> {
    await http().post(`/api/client/notifications/${id(nid)}/read`);
  }
  async markAllRead(): Promise<void> {
    await http().post('/api/client/notifications/read-all');
  }
  async sessions(): Promise<UserSession[]> {
    const { data } = await http().get<unknown>('/api/client/sessions');
    return parseDto(SessionListDtoSchema, data, 'GET /api/client/sessions').map(toSession);
  }
  async revokeSession(sid: string): Promise<void> {
    await http().post(`/api/client/sessions/${id(sid)}/revoke`);
  }
  async verifications(): Promise<VerificationRequest[]> {
    const { data } = await http().get<unknown>('/api/client/verifications');
    return parseDto(VerificationListDtoSchema, data, 'GET /api/client/verifications').map(toVerification);
  }
  async respond(vid: string, response: ClientResponse, password: string): Promise<VerificationRequest> {
    const body: VerificationResponseRequestDto = { response, password };
    const { data } = await http().post<unknown>(`/api/client/verifications/${id(vid)}/respond`, body);
    return toVerification(
      parseDto(VerificationDtoSchema, data, 'POST /api/client/verifications/{id}/respond'),
    );
  }
  async systemStatus(): Promise<SystemStatus> {
    const { data } = await http().get<unknown>('/api/system/status');
    return toSystemStatus(parseDto(SystemStatusDtoSchema, data, 'GET /api/system/status'));
  }
}
