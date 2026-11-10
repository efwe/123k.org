import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { LeafletMap, Polyline } from 'leaflet';
import { of, Subject } from 'rxjs';
import { routes } from '../app.routes';
import { TrackComponent } from '../track/track.component';
import { Track } from './track.model';
import { TrackService } from './track.service';
import { TracksComponent } from './tracks.component';
import { SnapsService } from '../snaps/snaps.service';

const first = {
  id: 'first', title: 'First track', startTime: '2026-11-08T10:00:00Z',
  endTime: '2026-11-08T11:30:00Z', distance: 12345, description: 'A walk in the hills.',
  trackPoints: [{ location: [50, 20] }, { location: [50.1, 20.1] }],
} as unknown as Track;
const second = {
  ...first, id: 'second', title: 'Second track',
  trackPoints: [{ location: [51, 21] }, { location: [51.1, 21.1] }],
} as unknown as Track;

function browserUrl(...ids: string[]): string {
  return TestBed.inject(Router).createUrlTree(['/tracks'], {
    queryParams: ids.length ? { selected: ids.join(',') } : {},
  }).toString();
}

function polylines(map: LeafletMap): Polyline[] {
  const lines: Polyline[] = [];
  map.eachLayer(layer => { if (layer instanceof Polyline) lines.push(layer); });
  return lines;
}

describe('Tracks multi-selection', () => {
  let harness: RouterTestingHarness;
  let service: { findAll: ReturnType<typeof vi.fn>; getTrack: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = {
      findAll: vi.fn(() => of([first, second])),
      getTrack: vi.fn((id: string) => of(id === first.id ? first : second)),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes), { provide: TrackService, useValue: service },
        { provide: SnapsService, useValue: { getSnaps: vi.fn(() => of([])) } },
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  it('selects multiple tracks with shareable query parameters and preserves the map', async () => {
    const component = await harness.navigateByUrl('/tracks', TracksComponent);
    const map = component.mapComponent().leafletMap()!;
    const buttons = harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>('.track-card');
    buttons[0].click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(browserUrl('first'));
    buttons[1].click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(browserUrl('first', 'second'));
    expect(harness.routeDebugElement!.componentInstance).toBe(component);
    expect(component.mapComponent().leafletMap()).toBe(map);
    expect(component.selectedTracks()).toEqual([first, second]);
    expect(polylines(map)).toHaveLength(2);
    expect([...buttons].every(button => button.getAttribute('aria-pressed') === 'true')).toBe(true);
  });

  it('restores both selections from a URL and allows panning and zooming', async () => {
    const component = await harness.navigateByUrl(browserUrl('first', 'second'), TracksComponent);
    const map = component.mapComponent().leafletMap()!;
    expect(component.selectedTracks()).toEqual([first, second]);
    expect(map.getCenter().lat).toBeCloseTo(51.05, 1);
    const fitBounds = vi.spyOn(map, 'fitBounds');
    map.setView([48, 18], 9, { animate: false });
    await harness.fixture.whenStable();
    expect(map.getCenter().lat).toBeCloseTo(48);
    expect(map.getZoom()).toBe(9);
    expect(fitBounds).not.toHaveBeenCalled();
  });

  it('refocuses a previously selected track without dropping the other selection or reloading', async () => {
    const component = await harness.navigateByUrl(browserUrl('first', 'second'), TracksComponent);
    const map = component.mapComponent().leafletMap()!;
    const fitBounds = vi.spyOn(map, 'fitBounds');
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.track-card')!.click();
    await harness.fixture.whenStable();
    expect(component.selectedTrackIds()).toEqual(new Set(['first', 'second']));
    expect(component.activeTrackId()).toBe('first');
    expect(service.getTrack).toHaveBeenCalledTimes(2);
    expect(polylines(map)).toHaveLength(2);
    expect(fitBounds).toHaveBeenCalledTimes(1);
  });

  it('recenters the current track when clicked again without duplicating it', async () => {
    const component = await harness.navigateByUrl(browserUrl('first'), TracksComponent);
    const map = component.mapComponent().leafletMap()!;
    map.setView([48, 18], 9, { animate: false });
    const fitBounds = vi.spyOn(map, 'fitBounds');
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.track-card')!.click();
    await harness.fixture.whenStable();
    expect(fitBounds).toHaveBeenCalledTimes(1);
    expect(component.selectedTracks()).toEqual([first]);
    expect(service.getTrack).toHaveBeenCalledTimes(1);
  });

  it.each([0, 1])('removes selection %s without moving the map or removing the other track', async index => {
    const component = await harness.navigateByUrl(browserUrl('first', 'second'), TracksComponent);
    const map = component.mapComponent().leafletMap()!;
    map.setView([48, 18], 9, { animate: false });
    const fitBounds = vi.spyOn(map, 'fitBounds');
    harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>('.remove-track')[index].click();
    await harness.fixture.whenStable();
    const remaining = index === 0 ? second : first;
    expect(component.selectedTracks()).toEqual([remaining]);
    expect(TestBed.inject(Router).url).toBe(browserUrl(remaining.id));
    expect(map.getCenter().lat).toBeCloseTo(48);
    expect(map.getZoom()).toBe(9);
    expect(polylines(map)).toHaveLength(1);
    expect(fitBounds).not.toHaveBeenCalled();
  });

  it('returns to /tracks when removing the last selection and allows selecting again', async () => {
    const component = await harness.navigateByUrl(browserUrl('first'), TracksComponent);
    const map = component.mapComponent().leafletMap()!;
    const fitBounds = vi.spyOn(map, 'fitBounds');
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.remove-track')!.click();
    await harness.fixture.whenStable();
    expect(component.selectedTracks()).toEqual([]);
    expect(TestBed.inject(Router).url).toBe('/tracks');
    expect(polylines(map)).toHaveLength(0);
    expect(fitBounds).not.toHaveBeenCalled();
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.track-card')!.click();
    await harness.fixture.whenStable();
    expect(component.selectedTracks()).toEqual([first]);
    expect(fitBounds).toHaveBeenCalledTimes(1);
  });

  it('handles responses arriving in reverse order without refocusing the earlier selection', async () => {
    const firstResponse = new Subject<Track>();
    const secondResponse = new Subject<Track>();
    service.getTrack.mockImplementation((id: string) => id === first.id ? firstResponse : secondResponse);
    const component = await harness.navigateByUrl(browserUrl('first'), TracksComponent);
    await harness.navigateByUrl(browserUrl('first', 'second'), TracksComponent);
    secondResponse.next(second);
    await harness.fixture.whenStable();
    const map = component.mapComponent().leafletMap()!;
    const fitBounds = vi.spyOn(map, 'fitBounds');
    firstResponse.next(first);
    await harness.fixture.whenStable();
    expect(component.selectedTracks()).toEqual([first, second]);
    expect(polylines(map)).toHaveLength(2);
    expect(component.activeTrackId()).toBe('second');
    expect(fitBounds).not.toHaveBeenCalled();
  });

  it('cancels removed selections before their responses arrive', async () => {
    const pending = new Subject<Track>();
    const component = await harness.navigateByUrl(browserUrl('first'), TracksComponent);
    service.getTrack.mockReturnValue(pending);
    await harness.navigateByUrl(browserUrl('first', 'second'), TracksComponent);
    await harness.navigateByUrl('/tracks', TracksComponent);
    pending.next(second);
    await harness.fixture.whenStable();
    expect(component.selectedTracks()).toEqual([]);
    expect(polylines(component.mapComponent().leafletMap()!)).toHaveLength(0);
  });

  it('preserves existing selections after a load error', async () => {
    const failure = new Subject<Track>();
    const component = await harness.navigateByUrl(browserUrl('first'), TracksComponent);
    service.getTrack.mockReturnValueOnce(failure);
    await harness.navigateByUrl(browserUrl('first', 'missing'), TracksComponent);
    failure.error(new Error('Missing track'));
    await harness.fixture.whenStable();
    expect(component.selectedTracks()).toEqual([first]);
    expect(harness.routeNativeElement!.querySelector('[role="alert"]')?.textContent).toContain('Could not load');
    await harness.navigateByUrl(browserUrl('first', 'second'), TracksComponent);
    expect(component.selectedTracks()).toEqual([first, second]);
    expect(component.loadError()).toBeUndefined();
  });

  it('opens Details separately and restores selections and map position on return', async () => {
    const browser = await harness.navigateByUrl(browserUrl('first', 'second'), TracksComponent);
    browser.mapComponent().leafletMap()!.setView([48, 18], 9, { animate: false });
    const link = harness.routeNativeElement!.querySelector<HTMLAnchorElement>('.track-details')!;
    expect(link.getAttribute('href')).toBe('/tracks/first');
    link.click();
    await harness.fixture.whenStable();
    expect(harness.routeDebugElement!.componentInstance).toBeInstanceOf(TrackComponent);
    expect(TestBed.inject(Router).url).toBe('/tracks/first');
    harness.routeNativeElement!.querySelector<HTMLAnchorElement>('.back-link')!.click();
    await harness.fixture.whenStable();
    const restored = harness.routeDebugElement!.componentInstance as TracksComponent;
    expect(restored).toBeInstanceOf(TracksComponent);
    expect(restored.selectedTracks()).toEqual([first, second]);
    const map = restored.mapComponent().leafletMap()!;
    expect(map.getCenter().lat).toBeCloseTo(48);
    expect(map.getCenter().lng).toBeCloseTo(18);
    expect(map.getZoom()).toBe(9);
    expect(polylines(map)).toHaveLength(2);
  });

  it('can open details without selecting the track', async () => {
    await harness.navigateByUrl('/tracks', TracksComponent);
    harness.routeNativeElement!.querySelector<HTMLAnchorElement>('.track-details')!.click();
    await harness.fixture.whenStable();
    const details = harness.routeDebugElement!.componentInstance as TrackComponent;
    expect(details.backQueryParams).toEqual({});
    expect(details.track()?.id).toBe('first');
  });
});
