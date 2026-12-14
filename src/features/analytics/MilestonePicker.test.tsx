import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { MilestonePicker } from '@/features/analytics/MilestonePicker';

const OPTIONS = Array.from({ length: 10 }, (_, i) => ({
  key: `m${i + 1}`,
  label: `M${i + 1} Milestone ${i + 1}`,
}));

/** The picker with its choice held in state, recording every choice it reports. */
function Harness({ initial, changes }: { initial: string[]; changes: string[][] }) {
  const [chosen, setChosen] = useState(initial);
  return (
    <MilestonePicker
      options={OPTIONS}
      chosen={chosen}
      onChange={(keys) => {
        changes.push(keys);
        setChosen(keys);
      }}
    />
  );
}

const box = (n: number) => screen.getByRole('checkbox', { name: `M${n} Milestone ${n}` });

it('disables the unchecked boxes once eight are chosen (R9)', async () => {
  const user = userEvent.setup();
  const changes: string[][] = [];
  render(<Harness initial={['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm10']} changes={changes} />);
  await user.click(screen.getByRole('button', { name: 'Milestones (7)' }));
  for (let n = 1; n <= 10; n += 1) expect(box(n)).toBeEnabled();

  await user.click(box(8));
  expect(screen.getByRole('button', { name: 'Milestones (8)' })).toBeInTheDocument();
  // The reported choice keeps the options' order.
  expect(changes.at(-1)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm8', 'm10']);
  expect(box(7)).toBeDisabled();
  expect(box(9)).toBeDisabled();
  expect(box(8)).toBeChecked();
  expect(box(8)).toBeEnabled();
  expect(box(1)).toBeEnabled();

  await user.click(box(1));
  expect(screen.getByRole('button', { name: 'Milestones (7)' })).toBeInTheDocument();
  expect(changes.at(-1)).toEqual(['m2', 'm3', 'm4', 'm5', 'm6', 'm8', 'm10']);
  expect(box(1)).not.toBeChecked();
  expect(box(7)).toBeEnabled();
  expect(box(9)).toBeEnabled();
});

it('disables the button when there are no milestones (R9)', () => {
  render(<MilestonePicker options={[]} chosen={[]} onChange={() => {}} />);
  expect(screen.getByRole('button', { name: 'Milestones (0)' })).toBeDisabled();
});
