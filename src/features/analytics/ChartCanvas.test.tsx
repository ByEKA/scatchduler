import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { ChartCanvas, type ChartCanvasProps } from '@/features/analytics/ChartCanvas';
// ChartCanvas redraws when the theme changes (useTheme), so it renders under the app's providers.
import { renderWithProviders as render } from '@/test/render';

it('offers the data as a table and a keyboard tooltip (R30)', async () => {
  const user = userEvent.setup();
  render(
    <ChartCanvas
      title="Finish date trend"
      height={240}
      render={(_draw, box) => ({
        plot: box,
        points: [
          { x: 10, y: 10, title: 'UP-01', lines: ['Forecast finish 30.11.2026'] },
          { x: 20, y: 20, title: 'UP-02', lines: ['Forecast finish 04.12.2026'] },
        ],
      })}
      table={{
        columns: ['Schedule', 'Forecast finish'],
        rows: [
          ['UP-01', '30.11.2026'],
          ['UP-02', '04.12.2026'],
        ],
      }}
    />,
  );
  const canvas = screen.getByRole('img', { name: 'Finish date trend' });
  canvas.focus();
  await user.keyboard('{ArrowRight}');
  expect(screen.getByRole('status')).toHaveTextContent(/UP-01.*Forecast finish 30\.11\.2026/);
  await user.keyboard('{End}');
  expect(screen.getByRole('status')).toHaveTextContent('UP-02');
  await user.click(screen.getByRole('button', { name: 'Table' }));
  expect(screen.getByRole('button', { name: 'Table' })).toHaveAttribute('aria-pressed', 'true');
  const table = screen.getByRole('table', { name: 'Finish date trend' });
  expect(within(table).getAllByRole('row')).toHaveLength(3);
});

it('hides the tooltip on Escape (R30)', async () => {
  const user = userEvent.setup();
  render(
    <ChartCanvas
      title="Finish date trend"
      height={240}
      render={(_draw, box) => ({
        plot: box,
        points: [{ x: 10, y: 10, title: 'UP-01', lines: ['Forecast finish 30.11.2026'] }],
      })}
      table={{ columns: ['Schedule', 'Forecast finish'], rows: [['UP-01', '30.11.2026']] }}
    />,
  );
  screen.getByRole('img', { name: 'Finish date trend' }).focus();
  await user.keyboard('{ArrowRight}');
  expect(screen.getByRole('status')).toHaveTextContent('UP-01');
  await user.keyboard('{Escape}');
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
});

const twoPoints = (): ChartCanvasProps => ({
  title: 'Finish date trend',
  height: 240,
  render: (_draw, box) => ({
    plot: box,
    points: [
      { x: 10, y: 10, title: 'UP-01', lines: ['Forecast finish 30.11.2026'] },
      { x: 100, y: 100, title: 'UP-02', lines: ['Forecast finish 04.12.2026'] },
    ],
  }),
  table: { columns: ['Schedule'], rows: [['UP-01'], ['UP-02']] },
});

it('shows the point nearest the pointer (R30)', () => {
  render(<ChartCanvas {...twoPoints()} />);
  const canvas = screen.getByRole('img', { name: 'Finish date trend' });
  fireEvent.pointerMove(canvas, { clientX: 90, clientY: 95 });
  expect(screen.getByRole('status')).toHaveTextContent('UP-02');
  fireEvent.pointerMove(canvas, { clientX: 15, clientY: 12 });
  expect(screen.getByRole('status')).toHaveTextContent('UP-01');
});

it('moves back with ArrowLeft and starts from the last point (R30)', async () => {
  const user = userEvent.setup();
  render(<ChartCanvas {...twoPoints()} />);
  screen.getByRole('img', { name: 'Finish date trend' }).focus();
  await user.keyboard('{ArrowLeft}');
  expect(screen.getByRole('status')).toHaveTextContent('UP-02');
  await user.keyboard('{ArrowLeft}');
  expect(screen.getByRole('status')).toHaveTextContent('UP-01');
  await user.keyboard('{ArrowLeft}');
  expect(screen.getByRole('status')).toHaveTextContent('UP-01');
});

it('hides the tooltip when the chart data changes (R30)', async () => {
  const user = userEvent.setup();
  const props = twoPoints();
  function Reloading() {
    const [render, setRender] = useState(() => props.render);
    return (
      <>
        <button type="button" onClick={() => setRender(() => props.render.bind(null))}>
          Reload
        </button>
        <ChartCanvas {...props} render={render} />
      </>
    );
  }
  render(<Reloading />);
  screen.getByRole('img', { name: 'Finish date trend' }).focus();
  await user.keyboard('{End}');
  expect(screen.getByRole('status')).toHaveTextContent('UP-02');
  fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
});

it("places the chart's controls under its heading, before the Table toggle", async () => {
  const user = userEvent.setup();
  render(<ChartCanvas {...twoPoints()} controls={<button type="button">Milestones (2)</button>} />);
  const heading = screen.getByRole('heading', { name: 'Finish date trend', level: 3 });
  const control = screen.getByRole('button', { name: 'Milestones (2)' });
  const toggle = screen.getByRole('button', { name: 'Table' });
  expect(heading.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(control.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // The controls stay while the table replaces the canvas.
  await user.click(toggle);
  expect(screen.getByRole('button', { name: 'Milestones (2)' })).toBeInTheDocument();
});
