import { isWeakPin } from './settings';

describe('isWeakPin (mirrors PinRules on the API)', () => {
  it('rejects repeats and straight runs', () => {
    for (const p of ['000000', '111111', '123456', '654321', '456789', '987654']) expect(isWeakPin(p)).toBe(true);
  });
  it('accepts other PINs', () => {
    for (const p of ['482915', '135790', '112233', '890123']) expect(isWeakPin(p)).toBe(false);
  });
});
