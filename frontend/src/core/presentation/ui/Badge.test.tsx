import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { STATUS_LABELS, TRANSACTION_STATUSES } from '@/core/domain';
import { RiskBadge, StatusBadge } from './Badge';

describe('StatusBadge', () => {
  it.each(TRANSACTION_STATUSES)('affiche le libellé français du statut %s', (status) => {
    render(<StatusBadge status={status} />);
    expect(screen.getByText(STATUS_LABELS[status])).toBeInTheDocument();
  });

  it('utilise des couleurs cohérentes : succès, alerte, danger', () => {
    const { rerender } = render(<StatusBadge status="EXECUTED" />);
    expect(screen.getByText('Exécutée').className).toContain('text-success');
    rerender(<StatusBadge status="SUSPENDED" />);
    expect(screen.getByText('Suspendue').className).toContain('text-warning');
    rerender(<StatusBadge status="REJECTED" />);
    expect(screen.getByText('Rejetée').className).toContain('text-danger');
  });
});

describe('RiskBadge', () => {
  it('affiche le niveau de risque', () => {
    render(<RiskBadge level="CRITICAL" />);
    expect(screen.getByText(/Risque critique/)).toBeInTheDocument();
  });
});
