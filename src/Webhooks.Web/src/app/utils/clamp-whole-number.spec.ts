import { clampWholeNumber } from './clamp-whole-number';

describe('clampWholeNumber', () => {
  it('rounds to the nearest whole number', () => {
    expect(clampWholeNumber(2.4, 1, 10)).toBe(2);
    expect(clampWholeNumber(2.6, 1, 10)).toBe(3);
  });

  it('keeps the value between min and max', () => {
    expect(clampWholeNumber(-5, 1, 10)).toBe(1);
    expect(clampWholeNumber(50, 1, 10)).toBe(10);
  });

  it('falls back to min for a missing number', () => {
    expect(clampWholeNumber(NaN, 1, 10)).toBe(1);
  });
});
