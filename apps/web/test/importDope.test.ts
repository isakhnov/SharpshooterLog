import { describe, expect, it } from 'vitest';
import { parseDopeTable } from '../src/lib/importDope';

describe('importing a come-up table', () => {
  it('reads a calculator CSV in mil, drop negative', () => {
    const t = parseDopeTable('Load: 6.5 CM 147 ELD-M\nRange (yd),Elevation (MIL),Windage (MIL),Velocity (fps)\n100,0.0,0.1,2611\n200,-0.3,0.2,2530\n600,-3.8,0.7,2210\n');
    expect(t.unit).toBe('mil');
    expect(t.rows.find((r) => r.yd === 600)!.moa).toBeCloseTo(3.8 * 3.43775, 2);
  });
  it('reads MOA tables split by tabs, and inches of drop', () => {
    expect(parseDopeTable('Range\tElev (MOA)\n100\t0\n500\t9.25\n1000\t31.5\n').rows.at(-1)).toEqual({ yd: 1000, moa: 31.5 });
    expect(parseDopeTable('Range (yd),Drop (in)\n100,0\n200,-3.1\n600,-82.0\n').rows.at(-1)!.moa).toBeCloseTo(82 / 6.2832, 2);
  });
  it('says why when it cannot read a file', () => {
    expect(() => parseDopeTable('hello\nworld')).toThrow(/header/);
  });
});

describe("Hornady 4DOF's solution table", () => {
  it('reads it pasted with its own column names, picking the come-up over the trajectory', () => {
    const t = parseDopeTable('Range (YDS)\tTrajectory (IN)\tTotal Come Up (MOA)\tTotal Windage (MOA)\n0\t-2.25\t-0.00\t0.00\n100\t0.00\t-0.00\t-0.04\n200\t-3.06\t+1.46\t-0.08\n1000\t-341.15\t+32.58\t-0.63\n');
    expect(t.column).toBe('Total Come Up (MOA)');
    expect(t.rows.find((r) => r.yd === 1000)!.moa).toBe(32.58);
  });
});
