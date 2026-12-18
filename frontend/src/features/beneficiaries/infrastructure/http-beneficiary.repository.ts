import { http } from '@/core/infrastructure/http-client';
import { parseDto } from '@/core/infrastructure/validate';
import type { Beneficiary, NewBeneficiary } from '../domain/entities/beneficiary';
import type { BeneficiaryRepository } from '../domain/repositories/beneficiary.repository';
import { BeneficiaryDtoSchema, BeneficiaryListDtoSchema } from './dto/beneficiary.dto';
import { toBeneficiary, toCreateRequest } from './mappers/beneficiary.mapper';

export class HttpBeneficiaryRepository implements BeneficiaryRepository {
  async list(): Promise<Beneficiary[]> {
    const { data } = await http().get<unknown>('/api/client/beneficiaries');
    return parseDto(BeneficiaryListDtoSchema, data, 'GET /api/client/beneficiaries').map(toBeneficiary);
  }

  async add(d: NewBeneficiary): Promise<Beneficiary> {
    const { data } = await http().post<unknown>('/api/client/beneficiaries', toCreateRequest(d));
    return toBeneficiary(parseDto(BeneficiaryDtoSchema, data, 'POST /api/client/beneficiaries'));
  }
}
