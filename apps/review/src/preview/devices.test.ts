import { fitScale, uiScaleFor } from './devices';

describe('[spec 9.4] scaling the iframe to the pane', () => {
  it('scales down when the pane is narrower than the device, never up', () => {
    expect(fitScale(720, 1440)).toBe(0.5);
    expect(fitScale(2000, 1440)).toBe(1);
    expect(fitScale(0, 1440)).toBe(1);
  });
  it('tells the overlay the inverse scale, rounded', () => {
    expect(uiScaleFor(0.5)).toBe(2);
    expect(uiScaleFor(1 / 3)).toBe(3);
  });
});
