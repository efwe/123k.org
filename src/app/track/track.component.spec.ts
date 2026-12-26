import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { LatLngBounds, LeafletMap, Marker, Polyline } from 'leaflet';
import { of, Subject, throwError } from 'rxjs';
import { routes } from '../app.routes';
import { MapComponent } from '../map/map.component';
import { Track } from '../tracks/track.model';
import { TrackService } from '../tracks/track.service';
import { TrackComponent } from './track.component';
import { SnapsService } from '../snaps/snaps.service';
import { Snap } from '../snaps/snap.model';
import { SnapCardComponent, SnapImageDialogComponent } from '../snaps/snap-card.component';
import { MatDialog } from '@angular/material/dialog';

const track = {
  id: 'first', title: 'A walk in the hills', description: 'Along the ridge.\nBack through the woods.',
  startTime: '2026-11-08T10:00:00Z', endTime: '2026-11-08T11:30:00Z', distance: 12345,
  boundingBox: {
    southWest: { location: [50, 20] }, northEast: { location: [50.1, 20.1] },
    southEast: { location: [50, 20.1] }, northWest: { location: [50.1, 20] },
  },
  trackPoints: [{ location: [50, 20] }, { location: [50.1, 20.1] }],
} as unknown as Track;

function snap(id: string, dateTaken: string): Snap {
  return {
    id, title: id, snapId: 1, secret: '', server: '', location: [50, 20], dateTaken,
    thumbNailUrl: `${id}-thumb.jpg`, thumbNailWidth: 100, thumbNailHeight: 75,
    previewUrl: `${id}-preview.jpg`, previewWidth: 640, previewHeight: 480,
    imageUrl: `${id}.jpg`, imageWidth: 1000, imageHeight: 750,
  };
}

describe('Track detail page', () => {
  let harness: RouterTestingHarness;
  let service: { findAll: ReturnType<typeof vi.fn>; getTrack: ReturnType<typeof vi.fn> };
  let snapsService: { getSnaps: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = { findAll: vi.fn(() => of([])), getTrack: vi.fn(() => of(track)) };
    snapsService = { getSnaps: vi.fn(() => of([])) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes), { provide: TrackService, useValue: service },
        { provide: SnapsService, useValue: snapsService },
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  function detailMap(): LeafletMap {
    return harness.routeDebugElement!.query(By.directive(MapComponent)).componentInstance.leafletMap();
  }

  function snapMarkers(): Marker[] {
    const markers: Marker[] = [];
    detailMap().eachLayer(layer => { if (layer instanceof Marker) markers.push(layer); });
    return markers;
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

  it('shows the campaign hash in the description and popup and frames it with the route', async () => {
    const geoHash = {
      location: [50.317037846887935, 20.43912118783582] as [number, number],
      date: '2026-12-26', djia: '50234.93',
    };
    service.getTrack.mockReturnValueOnce(of({ ...track, geoHash }));
    const fitBounds = vi.spyOn(LeafletMap.prototype, 'fitBounds');
    await harness.navigateByUrl('/tracks/first', TrackComponent);

    const label = 'Geohash for 2026-12-26 is 50.317038/20.439121';
    const description = harness.routeNativeElement!.querySelector('.track-description')!;
    expect(description.textContent).toContain(track.description);
    expect(description.textContent).toContain(label);
    const markers = snapMarkers();
    expect(markers).toHaveLength(1);
    expect(markers[0].getLatLng().lat).toBe(geoHash.location[0]);
    expect(markers[0].getLatLng().lng).toBe(geoHash.location[1]);
    expect(harness.routeNativeElement!.querySelector('.leaflet-marker-icon')?.getAttribute('src'))
      .toBe('pin-target.png');
    const bounds = new LatLngBounds(fitBounds.mock.calls.at(-1)![0]);
    expect(bounds.contains(geoHash.location)).toBe(true);
    expect(bounds.contains([50, 20])).toBe(true);
    expect(bounds.contains([50.1, 20.1])).toBe(true);

    markers[0].openPopup();
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement!.querySelector('.leaflet-popup-content')?.textContent).toBe(label);
    fitBounds.mockRestore();
  });

  it('shows the campaign map and description even without recorded points or user description', async () => {
    service.getTrack.mockReturnValueOnce(of({
      ...track, description: '', trackPoints: [],
      geoHash: { location: [0, -20.25], date: '2026-12-25', djia: '50234.93' },
    }));
    await harness.navigateByUrl('/tracks/first', TrackComponent);
    expect(harness.routeNativeElement!.querySelector('app-map')).not.toBeNull();
    expect(snapMarkers()).toHaveLength(1);
    expect(harness.routeNativeElement!.querySelector('.track-description')?.textContent)
      .toContain('Geohash for 2026-12-25 is 0.000000/-20.250000');
  });

  it('removes the campaign marker and text when navigating to a regular track', async () => {
    service.getTrack.mockReturnValueOnce(of({
      ...track, geoHash: { location: [50.3, 20.4], date: '2026-12-26', djia: '50234.93' },
    }));
    await harness.navigateByUrl('/tracks/first', TrackComponent);
    const previousMarker = snapMarkers()[0];
    const remove = vi.spyOn(previousMarker, 'remove');
    service.getTrack.mockReturnValueOnce(of({ ...track, id: 'second', geoHash: null }));
    await harness.navigateByUrl('/tracks/second', TrackComponent);
    expect(remove).toHaveBeenCalled();
    expect(snapMarkers()).toHaveLength(0);
    expect(harness.routeNativeElement!.querySelector('.track-description')?.textContent)
      .not.toContain('Geohash for');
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

  it('shows only walk snaps in the sidebar, capped at four, and all fetched snaps as markers', async () => {
    snapsService.getSnaps.mockReturnValue(of([
      snap('outside', '2026-11-08T09:59:59Z'),
      snap('start', track.startTime),
      snap('invalid', 'unknown'),
      snap('offset', '2026-11-08T12:00:00+01:00'),
      snap('end', track.endTime),
      snap('after', '2026-11-08T11:30:01Z'),
      snap('fourth', '2026-11-08T10:30:00Z'),
      snap('fifth', '2026-11-08T10:45:00Z'),
    ]));
    await harness.navigateByUrl('/tracks/first', TrackComponent);
    const bounds = snapsService.getSnaps.mock.calls[0][0];
    expect(bounds.getSouth()).toBeCloseTo(49.991, 3);
    expect(bounds.getNorth()).toBeCloseTo(50.109, 3);
    expect(bounds.getWest()).toBeCloseTo(19.986, 3);
    expect(bounds.getEast()).toBeCloseTo(20.114, 3);
    const cards = [...harness.routeNativeElement!.querySelectorAll('.track-snap')];
    expect(cards.map(card => card.querySelector('mat-card')?.getAttribute('aria-label')))
      .toEqual(['View start', 'View offset', 'View end', 'View fourth']);
    expect(snapMarkers()).toHaveLength(8);
    expect(harness.routeNativeElement!.querySelector('#snaps-heading')?.textContent).toBe('During this walk');
    detailMap().setView([48, 18], 9, { animate: false });
    await harness.fixture.whenStable();
    expect(snapsService.getSnaps).toHaveBeenCalledTimes(1);
  });

  it('renders nearby snaps only on the map with linked thumbnail popups', async () => {
    const photo = snap('nearby', '2018-05-06T19:35:00Z');
    photo.title = 'Woods <and> hills';
    snapsService.getSnaps.mockReturnValue(of([photo]));
    await harness.navigateByUrl('/tracks/first', TrackComponent);
    expect(harness.routeNativeElement!.querySelector('app-snap-card')).toBeNull();
    expect(harness.routeNativeElement!.querySelector('.track-snaps')?.textContent)
      .toContain('No snaps taken during this walk.');
    const markers = snapMarkers();
    expect(markers).toHaveLength(1);
    markers[0].openPopup();
    await harness.fixture.whenStable();
    const popup = harness.routeNativeElement!.querySelector('.leaflet-popup-content')!;
    expect(popup.querySelector('img')?.getAttribute('src')).toBe(photo.thumbNailUrl);
    expect(popup.querySelector('img')?.getAttribute('alt')).toBe(photo.title);
    expect(popup.querySelector('a')?.getAttribute('href')).toBe(photo.imageUrl);
    expect(popup.querySelector('a')?.getAttribute('target')).toBe('_blank');
    expect(popup.textContent).toContain('06/05/2018');
  });

  it('opens the existing image dialog from a snap card', async () => {
    const photo = snap('photo', track.startTime);
    snapsService.getSnaps.mockReturnValue(of([photo]));
    await harness.navigateByUrl('/tracks/first', TrackComponent);
    const dialog = harness.routeDebugElement!.query(By.directive(SnapCardComponent)).injector.get(MatDialog);
    const open = vi.spyOn(dialog, 'open');
    const map = detailMap();
    const fitBounds = vi.spyOn(map, 'fitBounds');
    const setView = vi.spyOn(map, 'setView');
    harness.routeNativeElement!.querySelector<HTMLElement>('mat-card')!.click();
    await harness.fixture.whenStable();
    expect(open).toHaveBeenCalledWith(SnapImageDialogComponent, expect.objectContaining({
      data: { imageUrl: photo.imageUrl, title: photo.dateTaken },
    }));
    expect(document.querySelector('mat-dialog-container')).not.toBeNull();
    expect(fitBounds).not.toHaveBeenCalled();
    expect(setView).not.toHaveBeenCalled();
    expect(snapMarkers()[0].isPopupOpen()).toBe(false);
    dialog.closeAll();
  });

  it('includes a walk photo outside the original bounds using explicit UTC and CET timestamps', async () => {
    const boundingBox = {
      southWest: { location: [50.76341154053807, 20.411318074911833] },
      northEast: { location: [50.77513916417956, 20.418680319562554] },
      southEast: { location: [50.76341154053807, 20.418680319562554] },
      northWest: { location: [50.77513916417956, 20.411318074911833] },
    };
    service.getTrack.mockReturnValueOnce(of({
      ...track, boundingBox, startTime: '2026-11-07T13:31:15Z', endTime: '2026-11-07T14:31:03Z',
    }));
    const photo = { ...snap('55638799591', '2026-11-07T14:44:06+01:00'), location: [50.758152, 20.405205] };
    snapsService.getSnaps.mockImplementation(bounds => of(bounds.contains(photo.location) ? [photo] : []));
    await harness.navigateByUrl('/tracks/first', TrackComponent);
    expect(harness.routeNativeElement!.querySelectorAll('app-snap-card')).toHaveLength(1);
    expect(harness.routeNativeElement!.querySelector('.during-activity')).not.toBeNull();
    expect(snapMarkers()).toHaveLength(1);
    expect(boundingBox.southWest.location).toEqual([50.76341154053807, 20.411318074911833]);
  });

  it('keeps the track framing when snaps outside the track bounds arrive', async () => {
    const pending = new Subject<Snap[]>();
    snapsService.getSnaps.mockReturnValueOnce(pending);
    await harness.navigateByUrl('/tracks/first', TrackComponent);
    const map = detailMap();
    const fitBounds = vi.spyOn(map, 'fitBounds');
    const initialCenter = map.getCenter();
    const initialZoom = map.getZoom();
    const walkPhoto: Snap = { ...snap('walk', track.startTime), location: [49.995, 19.995] };
    const nearbyPhoto: Snap = { ...snap('nearby', '2018-05-06T19:35:00Z'), location: [50.105, 20.105] };
    pending.next([walkPhoto, nearbyPhoto]);
    await harness.fixture.whenStable();

    expect(snapMarkers()).toHaveLength(2);
    expect(harness.routeNativeElement!.querySelectorAll('app-snap-card')).toHaveLength(1);
    expect(fitBounds).not.toHaveBeenCalled();
    expect(map.getCenter()).toEqual(initialCenter);
    expect(map.getZoom()).toBe(initialZoom);

    map.setView([48, 18], 9, { animate: false });
    await harness.fixture.whenStable();
    expect(fitBounds).not.toHaveBeenCalled();
  });

  it('keeps the track visible while snaps load, and retries failed snaps independently', async () => {
    const pending = new Subject<Snap[]>();
    snapsService.getSnaps.mockReturnValueOnce(pending);
    await harness.navigateByUrl('/tracks/first', TrackComponent);
    expect(harness.routeNativeElement!.querySelector('h1')?.textContent).toBe(track.title);
    expect(harness.routeNativeElement!.querySelector('.track-snaps [role="status"]')?.textContent)
      .toContain('Loading snaps');
    pending.error(new Error('Offline'));
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement!.querySelector('.track-snaps [role="alert"]')?.textContent)
      .toContain('Could not load snaps');
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.track-snaps button')!.click();
    await harness.fixture.whenStable();
    expect(snapsService.getSnaps).toHaveBeenCalledTimes(2);
    expect(service.getTrack).toHaveBeenCalledTimes(1);
    expect(harness.routeNativeElement!.querySelector('.track-snaps')?.textContent).toContain('No snaps');
  });

  it('cancels stale snaps on navigation and skips requests without usable bounds', async () => {
    const pending = new Subject<Snap[]>();
    snapsService.getSnaps.mockReturnValueOnce(pending);
    await harness.navigateByUrl('/tracks/first', TrackComponent);
    service.getTrack.mockReturnValueOnce(of({ ...track, id: 'second', boundingBox: undefined }));
    await harness.navigateByUrl('/tracks/second', TrackComponent);
    pending.next([snap('stale', track.startTime)]);
    await harness.fixture.whenStable();
    expect(snapsService.getSnaps).toHaveBeenCalledTimes(1);
    expect(harness.routeNativeElement!.querySelector('app-snap-card')).toBeNull();
    expect(snapMarkers()).toHaveLength(0);
  });

  it('removes the previous walk markers when navigating to another track', async () => {
    snapsService.getSnaps.mockReturnValueOnce(of([snap('old', track.startTime)]));
    await harness.navigateByUrl('/tracks/first', TrackComponent);
    expect(snapMarkers()).toHaveLength(1);
    await harness.navigateByUrl('/tracks/second', TrackComponent);
    expect(snapMarkers()).toHaveLength(0);
    expect(harness.routeNativeElement!.querySelector('app-snap-card')).toBeNull();
  });
});
