import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FilterMenu } from '@/features/schedule/FilterMenu';

describe('FilterMenu (R23)', () => {
  it('shows the three group labels when opened', async () => {
    const user = userEvent.setup();
    render(<FilterMenu value={new Set()} onChange={vi.fn()} hasComparison />);
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    expect(screen.getByText('Status')).toBeVisible();
    expect(screen.getByText('Progress')).toBeVisible();
    expect(screen.getByText('Float and baseline')).toBeVisible();
  });

  it('calls onChange with the checked filter', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FilterMenu value={new Set()} onChange={onChange} hasComparison />);
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'In progress' }));
    expect(onChange).toHaveBeenCalledWith(new Set(['inProgress']));
  });

  it('counts the filters and clears them', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <FilterMenu value={new Set(['critical', 'completed'])} onChange={onChange} hasComparison />,
    );
    expect(screen.getByRole('button', { name: '2 filters' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onChange).toHaveBeenCalledWith(new Set());
  });

  it('disables Behind baseline without a comparison', async () => {
    const user = userEvent.setup();
    render(<FilterMenu value={new Set()} onChange={vi.fn()} hasComparison={false} />);
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    expect(screen.getByRole('menuitemcheckbox', { name: 'Behind baseline' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByText('Choose a schedule to compare with.')).toBeInTheDocument();
  });
});
