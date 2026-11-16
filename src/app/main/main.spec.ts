import { TestBed } from '@angular/core/testing';
import { Marker } from 'leaflet';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { Snap } from '../snaps/snap.model';
import { SnapsMapComponent } from '../snaps/snaps-map.component';
import { SnapsService } from '../snaps/snaps.service';
import { By } from '@angular/platform-browser';
import { Main } from './main';

const snap: Snap = {
  id: 'photo', title: 'A photo', snapId: 1, secret: '', server: '',
  location: [50.8, 20.46], thumbNailUrl: 'thumbnail.jpg', thumbNailWidth: 100, thumbNailHeight: 75,
  previewUrl: 'preview.jpg', previewWidth: 640, previewHeight: 480,
  imageUrl: 'photo.jpg', imageWidth: 1000, imageHeight: 750, dateTaken: '2026-11-08',
};

describe('Map interactions and snap selection', () => {
  async function selectSnap() {
    TestBed.configureTestingModule({
      providers: [{ provide: SnapsService, useValue: { getSnaps: vi.fn(() => of([{ ...snap }])) } }],
    });
    const fixture = TestBed.createComponent(Main);
    fixture.detectChanges();
    await fixture.whenStable();
    const component = fixture.debugElement.query(By.directive(SnapsMapComponent))
      .componentInstance as SnapsMapComponent;
    const map = component.mapComponent().leafletMap()!;
    map.options.zoomAnimation = false;
    fixture.componentInstance.onSnapSelected(snap);
    await fixture.whenStable();
    const markers: Marker[] = [];
    map.eachLayer(layer => { if (layer instanceof Marker) markers.push(layer); });
    expect(fixture.componentInstance.selectedSnap()).toBe(snap);
    expect(markers[0].isPopupOpen()).toBe(true);
    return { fixture, map, marker: markers[0] };
  }

  it.each(['pan', 'zoom'] as const)('clears selection on user %s and keeps it cleared after responses', async action => {
    const { fixture, map, marker } = await selectSnap();
    if (action === 'pan') {
      map.panBy([10, 0], { animate: false, originalEvent: new KeyboardEvent('keydown') });
    } else {
      map.setZoom(map.getZoom() + 1, { animate: false, originalEvent: new WheelEvent('wheel') });
    }
    await fixture.whenStable();
    expect(fixture.componentInstance.selectedSnap()).toBeUndefined();
    expect(marker.isPopupOpen()).toBe(false);

    const opened = vi.fn();
    map.on('popupopen', opened);
    // A later response changes marker content, so this also exercises marker replacement.
    fixture.componentInstance.snaps.set([{ ...snap, title: 'Refreshed photo' }]);
    await fixture.whenStable();
    expect(fixture.componentInstance.selectedSnap()).toBeUndefined();
    expect(opened).not.toHaveBeenCalled();
    map.eachLayer(layer => {
      if (layer instanceof Marker) expect(layer.isPopupOpen()).toBe(false);
    });
  });

  it('preserves selection during programmatic movement and bounds responses', async () => {
    const { fixture, map, marker } = await selectSnap();
    map.panBy([10, 0], { animate: false });
    await fixture.whenStable();
    expect(fixture.componentInstance.selectedSnap()).toBe(snap);
    expect(marker.isPopupOpen()).toBe(true);
  });
});
