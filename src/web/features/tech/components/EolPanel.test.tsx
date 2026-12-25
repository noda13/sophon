import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EolPanel } from './EolPanel';

afterEach(cleanup);

const item = (cycle: string, eol: string) => ({ product: 'Node.js', cycle, eol, daysLeft: 999 });

describe('EolPanel', () => {
  it('180日以内を近い順に出し、残りは折りたたむ', () => {
    render(
      <EolPanel
        items={[item('c100', '2027-04-05'), item('c400', '2028-01-30'), item('c10', '2027-01-05')]}
        today={new Date(2026, 11, 26)}
      />,
    );

    const near = within(screen.getByRole('region', { name: '180日以内に終了' }));
    expect(near.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('残10日'),
      expect.stringContaining('残100日'),
    ]);
    const details = screen.getByText('c400').closest('details');
    expect(details).not.toBeNull();
    expect(details!.open).toBe(false);
    expect(screen.getByText('c10').closest('details')).toBeNull();
  });
});
