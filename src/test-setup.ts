import { vi } from 'vitest';

// jsdom has no layout engine or ResizeObserver; Leaflet 2 observes map and popup sizes.
vi.stubGlobal('ResizeObserver', class implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
});

// jsdom also lacks media-query evaluation, including Leaflet's reduced-motion check.
vi.stubGlobal('matchMedia', (query: string): MediaQueryList => ({
  matches: false,
  media: query,
  onchange: null,
  addListener(): void {},
  removeListener(): void {},
  addEventListener(): void {},
  removeEventListener(): void {},
  dispatchEvent(): boolean { return true; },
}));
