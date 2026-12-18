import type { Beneficiary, NewBeneficiary } from '../../domain/entities/beneficiary';
import type { BeneficiaryDto, CreateBeneficiaryRequestDto } from '../dto/beneficiary.dto';

export function toBeneficiary(dto: BeneficiaryDto): Beneficiary {
  return {
    id: dto.id,
    alias: dto.alias,
    accountNumber: dto.account_number,
    holderName: dto.holder_name,
    currency: dto.currency,
    status: dto.status,
    createdAt: new Date(dto.created_at),
  };
}

export function toCreateRequest(d: NewBeneficiary): CreateBeneficiaryRequestDto {
  return { account_number: d.accountNumber, alias: d.alias };
}
