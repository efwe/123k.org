import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Map as LeafletMap, Polyline } from 'leaflet';
import { of, Subject, throwError } from 'rxjs';
import { routes } from '../app.routes';
import { MapComponent } from '../map/map.component';
import { Track } from '../tracks/track.model';
import { TrackService } from '../tracks/track.service';
import { TrackComponent } from './track.component';

const track = {
  id: 'first', title: 'A walk in the hills', description: 'Along the ridge.\nBack through the woods.',
  startTime: '2026-11-08T10:00:00Z', endTime: '2026-11-08T11:30:00Z', distance: 12345,
  trackPoints: [{ location: [50, 20] }, { location: [50.1, 20.1] }],
} as unknown as Track;

describe('Track detail page', () => {
  let harness: RouterTestingHarness;
  let service: { findAll: ReturnType<typeof vi.fn>; getTrack: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = { findAll: vi.fn(() => of([])), getTrack: vi.fn(() => of(track)) };
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: TrackService, useValue: service }],
    });
    harness = await RouterTestingHarness.create();
  });

  function detailMap(): LeafletMap {
    return harness.routeDebugElement!.query(By.directive(MapComponent)).componentInstance.leafletMap();
  }

  it('opens a direct deep link with its title, description, statistics, and track map', async () => {
    const component = await harness.navigateByUrl('/tracks/first', TrackComponent);
    expect(service.getTrack).toHaveBeenCalledWith('first');
    expect(service.findAll).not.toHaveBeenCalled();
    const page = harness.routeNativeElement!;
    expect(page.querySelector('h1')?.textContent).toBe(track.title);
    expect(page.querySelector('.track-description')?.textContent).toContain(track.description);
    expect(page.querySelector('.track-stats')?.textContent).toContain('12.35');
    expect(component.duration()).toBe('1 h 30 min');
    expect(page.querySelector('.back-link')?.getAttribute('href')).toBe('/tracks');
    expect(page.querySelector('app-map')).not.toBeNull();
    const lines: Polyline[] = [];
    detailMap().eachLayer(layer => { if (layer instanceof Polyline) lines.push(layer); });
    expect(lines).toHaveLength(1);
    expect(lines[0].getBounds().getSouthWest().lat).toBe(50);
    expect(detailMap().getCenter().lat).toBeCloseTo(50.05, 1);
  });

  it('allows panning and zooming the detail map without resetting it', async () => {
    await harness.navigateByUrl('/tracks/first', TrackComponent);
    const map = detailMap();
    const fitBounds = vi.spyOn(map, 'fitBounds');
    map.setView([48, 18], 9, { animate: false });
    await harness.fixture.whenStable();
    expect(map.getCenter().lat).toBeCloseTo(48);
    expect(map.getZoom()).toBe(9);
    expect(fitBounds).not.toHaveBeenCalled();
  });

  it('shows a loading state until the detail request completes', async () => {
    const pending = new Subject<Track>();
    service.getTrack.mockReturnValue(pending);
    await harness.navigateByUrl('/tracks/first', TrackComponent);
    expect(harness.routeNativeElement!.querySelector('[role="status"]')?.textContent).toContain('Loading');
    expect(harness.routeNativeElement!.querySelector('main')?.getAttribute('aria-busy')).toBe('true');
    pending.next(track);
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement!.querySelector('h1')?.textContent).toBe(track.title);
    expect(harness.routeNativeElement!.querySelector('main')?.getAttribute('aria-busy')).toBe('false');
  });

  it('shows a missing-track message and retries successfully', async () => {
    service.getTrack.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
    await harness.navigateByUrl('/tracks/missing', TrackComponent);
    expect(harness.routeNativeElement!.querySelector('[role="alert"]')?.textContent).toContain('could not be found');
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('button')!.click();
    await harness.fixture.whenStable();
    expect(service.getTrack).toHaveBeenCalledTimes(2);
    expect(harness.routeNativeElement!.querySelector('h1')?.textContent).toBe(track.title);
  });

  it('reports network failures without displaying stale track content', async () => {
    await harness.navigateByUrl('/tracks/first', TrackComponent);
    service.getTrack.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    await harness.navigateByUrl('/tracks/offline', TrackComponent);
    expect(harness.routeNativeElement!.querySelector('[role="alert"]')?.textContent).toContain('Could not load');
    expect(harness.routeNativeElement!.querySelector('h1')).toBeNull();
    expect(harness.routeNativeElement!.querySelector('app-map')).toBeNull();
  });

  it('ignores a stale response when navigating to another detail page', async () => {
    const pending = new Subject<Track>();
    service.getTrack.mockReturnValueOnce(pending);
    const component = await harness.navigateByUrl('/tracks/old', TrackComponent);
    await harness.navigateByUrl('/tracks/first', TrackComponent);
    pending.next({ ...track, id: 'old', title: 'Old track' });
    await harness.fixture.whenStable();
    expect(component.track()?.id).toBe('first');
    expect(harness.routeNativeElement!.querySelector('h1')?.textContent).toBe(track.title);
  });

  it('handles absent locations and invalid statistics without inventing values', async () => {
    service.getTrack.mockReturnValueOnce(of({
      ...track, trackPoints: [], distance: undefined, endTime: '', description: '',
    }));
    const component = await harness.navigateByUrl('/tracks/first', TrackComponent);
    expect(component.duration()).toBeUndefined();
    expect(component.distanceKm()).toBeUndefined();
    expect(harness.routeNativeElement!.querySelector('.empty-map')?.textContent).toContain('No location data');
    expect(harness.routeNativeElement!.querySelector('app-map')).toBeNull();
    expect(harness.routeNativeElement!.querySelector('.track-description')).toBeNull();
  });
});
