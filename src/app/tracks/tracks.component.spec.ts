import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Map as LeafletMap, Polyline } from 'leaflet';
import { of, Subject } from 'rxjs';
import { routes } from '../app.routes';
import { Track } from './track.model';
import { TrackService } from './track.service';
import { TracksComponent } from './tracks.component';

const first = {
  id: 'first', title: 'First track', startTime: '2026-11-08T10:00:00Z',
  trackPoints: [{ location: [50, 20] }, { location: [50.1, 20.1] }],
} as unknown as Track;
const second = {
  id: 'second', title: 'Second track', startTime: '2026-11-08T11:00:00Z',
  trackPoints: [{ location: [51, 21] }, { location: [51.1, 21.1] }],
} as unknown as Track;

describe('Tracks multi-selection', () => {
  let harness: RouterTestingHarness;
  let service: { findAll: ReturnType<typeof vi.fn>; getTrack: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = {
      findAll: vi.fn(() => of([first, second])),
      getTrack: vi.fn((id: string) => of(id === first.id ? first : second)),
    };
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: TrackService, useValue: service }],
    });
    harness = await RouterTestingHarness.create();
  });

  function polylines(map: LeafletMap): Polyline[] {
    const lines: Polyline[] = [];
    map.eachLayer(layer => { if (layer instanceof Polyline) lines.push(layer); });
    return lines;
  }

  it('retains the component, map, and both selected tracks when the URL changes', async () => {
    const component = await harness.navigateByUrl('/tracks', TracksComponent);
    const map = component.mapComponent().leafletMap()!;
    expect(component.selectedTracks()).toEqual([]);

    const buttons = harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>('.track-card');
    buttons[0].click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/tracks/first');
    expect(component.selectedTracks()).toEqual([first]);

    buttons[1].click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/tracks/second');
    expect(harness.routeDebugElement!.componentInstance).toBe(component);
    expect(component.mapComponent().leafletMap()).toBe(map);
    expect(component.selectedTracks()).toEqual([first, second]);
    expect(polylines(map)).toHaveLength(2);
    expect([...buttons].every(button => button.getAttribute('aria-pressed') === 'true')).toBe(true);
    expect(harness.routeNativeElement!.querySelector('mat-sidenav')).toBeNull();
  });

  it('opens a deep link and allows panning and zooming without resetting the view', async () => {
    const component = await harness.navigateByUrl('/tracks/first', TracksComponent);
    const map = component.mapComponent().leafletMap()!;
    expect(component.selectedTracks()).toEqual([first]);
    expect(polylines(map)).toHaveLength(1);
    const fitBounds = vi.spyOn(map, 'fitBounds');
    map.setView([48, 18], 9, { animate: false });
    await harness.fixture.whenStable();
    expect(map.getCenter().lat).toBeCloseTo(48);
    expect(map.getZoom()).toBe(9);
    expect(fitBounds).not.toHaveBeenCalled();
  });

  it('reuses loaded tracks and keeps both selected when navigating back to one', async () => {
    const component = await harness.navigateByUrl('/tracks/first', TracksComponent);
    await harness.navigateByUrl('/tracks/second', TracksComponent);
    await harness.navigateByUrl('/tracks/first', TracksComponent);
    expect(component.selectedTracks()).toEqual([first, second]);
    expect(service.getTrack).toHaveBeenCalledTimes(2);
    expect(polylines(component.mapComponent().leafletMap()!)).toHaveLength(2);
  });

  it('recenters the current track when clicked again without duplicating it', async () => {
    const component = await harness.navigateByUrl('/tracks/first', TracksComponent);
    const map = component.mapComponent().leafletMap()!;
    map.setView([48, 18], 9, { animate: false });
    const fitBounds = vi.spyOn(map, 'fitBounds');
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.track-card')!.click();
    await harness.fixture.whenStable();
    expect(fitBounds).toHaveBeenCalledTimes(1);
    expect(component.selectedTracks()).toEqual([first]);
    expect(service.getTrack).toHaveBeenCalledTimes(1);
    expect(polylines(map)).toHaveLength(1);
  });

  it('removes an earlier track using its close button without focusing or changing the URL', async () => {
    const component = await harness.navigateByUrl('/tracks/first', TracksComponent);
    await harness.navigateByUrl('/tracks/second', TracksComponent);
    const map = component.mapComponent().leafletMap()!;
    const fitBounds = vi.spyOn(map, 'fitBounds');
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.remove-track')!.click();
    await harness.fixture.whenStable();
    expect(component.selectedTracks()).toEqual([second]);
    expect(TestBed.inject(Router).url).toBe('/tracks/second');
    expect(polylines(map)).toHaveLength(1);
    expect(fitBounds).not.toHaveBeenCalled();
    expect(harness.routeNativeElement!.querySelector('.track-row')!.querySelector('.remove-track')).toBeNull();
  });

  it('removes the active track and links to a remaining track without moving the map', async () => {
    const component = await harness.navigateByUrl('/tracks/first', TracksComponent);
    await harness.navigateByUrl('/tracks/second', TracksComponent);
    const map = component.mapComponent().leafletMap()!;
    map.setView([48, 18], 9, { animate: false });
    const fitBounds = vi.spyOn(map, 'fitBounds');
    const closeButtons = harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>('.remove-track');
    closeButtons[1].click();
    await harness.fixture.whenStable();
    expect(component.selectedTracks()).toEqual([first]);
    expect(TestBed.inject(Router).url).toBe('/tracks/first');
    expect(map.getCenter().lat).toBeCloseTo(48);
    expect(map.getZoom()).toBe(9);
    expect(fitBounds).not.toHaveBeenCalled();
    expect(polylines(map)).toHaveLength(1);

    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.track-card')!.click();
    await harness.fixture.whenStable();
    expect(fitBounds).toHaveBeenCalledTimes(1);
  });

  it('returns to /tracks after removing the last track and allows selecting it again', async () => {
    const component = await harness.navigateByUrl('/tracks/first', TracksComponent);
    const map = component.mapComponent().leafletMap()!;
    const fitBounds = vi.spyOn(map, 'fitBounds');
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.remove-track')!.click();
    await harness.fixture.whenStable();
    expect(component.selectedTracks()).toEqual([]);
    expect(TestBed.inject(Router).url).toBe('/tracks');
    expect(harness.routeNativeElement!.querySelector('.remove-track')).toBeNull();
    expect(polylines(map)).toHaveLength(0);
    expect(fitBounds).not.toHaveBeenCalled();

    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.track-card')!.click();
    await harness.fixture.whenStable();
    expect(component.selectedTracks()).toEqual([first]);
    expect(TestBed.inject(Router).url).toBe('/tracks/first');
    expect(fitBounds).toHaveBeenCalledTimes(1);
  });

  it('keeps both tracks if responses arrive in reverse order and focuses the latest URL', async () => {
    const firstResponse = new Subject<Track>();
    const secondResponse = new Subject<Track>();
    service.getTrack.mockImplementation((id: string) => id === first.id ? firstResponse : secondResponse);
    const component = await harness.navigateByUrl('/tracks/first', TracksComponent);
    await harness.navigateByUrl('/tracks/second', TracksComponent);
    secondResponse.next(second);
    await harness.fixture.whenStable();
    const map = component.mapComponent().leafletMap()!;
    const fitBounds = vi.spyOn(map, 'fitBounds');
    firstResponse.next(first);
    await harness.fixture.whenStable();
    expect(component.selectedTrackIds()).toEqual(new Set(['first', 'second']));
    expect(polylines(map)).toHaveLength(2);
    expect(component.activeTrackId()).toBe('second');
    expect(fitBounds).not.toHaveBeenCalled();
  });

  it('clears tracks on /tracks and cancels pending selections', async () => {
    const pending = new Subject<Track>();
    const component = await harness.navigateByUrl('/tracks/first', TracksComponent);
    service.getTrack.mockReturnValue(pending);
    await harness.navigateByUrl('/tracks/second', TracksComponent);
    await harness.navigateByUrl('/tracks', TracksComponent);
    pending.next(second);
    await harness.fixture.whenStable();
    expect(component.selectedTracks()).toEqual([]);
    expect(polylines(component.mapComponent().leafletMap()!)).toHaveLength(0);
  });

  it('keeps existing selections after a load error and can select another track', async () => {
    const failure = new Subject<Track>();
    const component = await harness.navigateByUrl('/tracks/first', TracksComponent);
    service.getTrack.mockReturnValueOnce(failure);
    await harness.navigateByUrl('/tracks/missing', TracksComponent);
    failure.error(new Error('Missing track'));
    await harness.fixture.whenStable();
    expect(component.selectedTracks()).toEqual([first]);
    expect(harness.routeNativeElement!.querySelector('[role="alert"]')?.textContent).toContain('Could not load');
    await harness.navigateByUrl('/tracks/second', TracksComponent);
    expect(component.selectedTracks()).toEqual([first, second]);
    expect(component.loadError()).toBeUndefined();
  });
});
