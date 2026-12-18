import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { moneyFromDecimal } from '@/core/domain';
import { TransferForm, type BeneficiaryOption, type SourceAccountOption } from './TransferForm';

const accounts: SourceAccountOption[] = [
  {
    id: 'ACC-USD',
    label: 'Compte courant USD',
    number: 'RS-CD-1000-523400-USD',
    balance: moneyFromDecimal('15000', 'USD'),
    status: 'ACTIVE',
  },
  {
    id: 'ACC-CDF',
    label: 'Compte épargne CDF',
    number: 'RS-CD-1000-523407-CDF',
    balance: moneyFromDecimal('4250000', 'CDF'),
    status: 'ACTIVE',
  },
];
const beneficiaries: BeneficiaryOption[] = [
  {
    id: 'BEN-USD',
    alias: 'Jonathan Mukendi',
    accountNumber: 'RS-CD-1002-523662-USD',
    currency: 'USD',
    isNew: false,
  },
  {
    id: 'BEN-CDF',
    alias: 'Esther Kasongo',
    accountNumber: 'RS-CD-1003-523800-CDF',
    currency: 'CDF',
    isNew: true,
  },
];

function setup() {
  const onSubmit = vi.fn();
  render(<TransferForm accounts={accounts} beneficiaries={beneficiaries} onSubmit={onSubmit} />);
  return { onSubmit, user: userEvent.setup() };
}

describe('TransferForm', () => {
  it('ne propose que les bénéficiaires dans la devise du compte débité', async () => {
    const { user } = setup();
    const ben = screen.getByLabelText('Bénéficiaire');
    expect(ben).toHaveTextContent('Jonathan Mukendi');
    expect(ben).not.toHaveTextContent('Esther Kasongo');
    await user.selectOptions(screen.getByLabelText('Compte à débiter'), 'ACC-CDF');
    expect(screen.getByLabelText('Bénéficiaire')).toHaveTextContent(/Esther Kasongo .*\(nouveau\)/);
  });

  it('affiche les erreurs de validation sans soumettre', async () => {
    const { user, onSubmit } = setup();
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(await screen.findByText('Choisissez un bénéficiaire')).toBeInTheDocument();
    expect(screen.getByText('Montant requis')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('refuse un montant supérieur au solde', async () => {
    const { user, onSubmit } = setup();
    await user.selectOptions(screen.getByLabelText('Bénéficiaire'), 'BEN-USD');
    await user.type(screen.getByLabelText(/Montant/), '20000');
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(await screen.findByText('Solde insuffisant.')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('soumet un montant converti en unités mineures (virgule acceptée)', async () => {
    const { user, onSubmit } = setup();
    await user.selectOptions(screen.getByLabelText('Bénéficiaire'), 'BEN-USD');
    await user.type(screen.getByLabelText(/Montant/), '150,50');
    await user.type(screen.getByLabelText(/Motif/), 'Frais scolaires');
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const [values, amount, source] = onSubmit.mock.calls[0] as [
      { beneficiaryId: string; description: string },
      { minor: number; currency: string },
      SourceAccountOption,
    ];
    expect(values.beneficiaryId).toBe('BEN-USD');
    expect(values.description).toBe('Frais scolaires');
    expect(amount).toEqual({ minor: 15050, currency: 'USD' });
    expect(source.id).toBe('ACC-USD');
  });
});
