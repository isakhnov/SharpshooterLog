import { describe, expect, it } from 'vitest';
import { parseNum } from '../src/ui/kit';

describe('typed numbers', () => {
  it('reads decimals, fractions and blanks', () => {
    expect(parseNum('12.75')).toBe(12.75);
    expect(parseNum('12 3/4')).toBe(12.75);
    expect(parseNum('3/4')).toBe(0.75);
    expect(parseNum('-1/2')).toBe(-0.5);
    expect(parseNum('0,5')).toBe(0.5);
    expect(parseNum('')).toBeNull();
    expect(Number.isNaN(parseNum('abc'))).toBe(true);
  });
});
