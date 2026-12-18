import { parseDto } from '@/core/infrastructure/validate';
import { mockApi } from '@/mocks';
import type { Beneficiary, NewBeneficiary } from '../domain/entities/beneficiary';
import type { BeneficiaryRepository } from '../domain/repositories/beneficiary.repository';
import { BeneficiaryDtoSchema, BeneficiaryListDtoSchema } from './dto/beneficiary.dto';
import { toBeneficiary, toCreateRequest } from './mappers/beneficiary.mapper';

export class MockBeneficiaryRepository implements BeneficiaryRepository {
  async list(): Promise<Beneficiary[]> {
    const data: unknown = await mockApi.client.beneficiaries();
    return parseDto(BeneficiaryListDtoSchema, data, 'mock beneficiaries').map(toBeneficiary);
  }

  async add(d: NewBeneficiary): Promise<Beneficiary> {
    const data: unknown = await mockApi.client.addBeneficiary(toCreateRequest(d));
    return toBeneficiary(parseDto(BeneficiaryDtoSchema, data, 'mock add beneficiary'));
  }
}
