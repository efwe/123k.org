import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Marker } from 'leaflet';
import { Snap } from './snap.model';
import { SnapsMapComponent } from './snaps-map.component';

const snap: Snap = {
  id: 'photo', title: 'A photo', snapId: 1, secret: '', server: '',
  location: [50, 20], thumbNailUrl: 'thumbnail.jpg', thumbNailWidth: 100, thumbNailHeight: 75,
  previewUrl: 'preview.jpg', previewWidth: 640, previewHeight: 480,
  imageUrl: 'photo.jpg', imageWidth: 1000, imageHeight: 750, dateTaken: '2026-11-08',
};

describe('Photo map with Leaflet 2', () => {
  it('keeps a selected popup intact across bounds responses without recentering', async () => {
    const fixture = TestBed.createComponent(SnapsMapComponent);
    fixture.componentRef.setInput('snaps', [snap]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentRef.setInput('selectedSnap', snap);
    await fixture.whenStable();

    const map = fixture.componentInstance.mapComponent().leafletMap()!;
    const popup = fixture.nativeElement.querySelector('.leaflet-popup');
    const setView = vi.spyOn(map, 'setView');
    const events: string[] = [];
    map.on('popupopen popupclose', event => events.push(event.type));
    const markers: Marker[] = [];
    map.eachLayer(layer => { if (layer instanceof Marker) markers.push(layer); });

    for (let i = 0; i < 3; i++) {
      fixture.componentRef.setInput('snaps', [{ ...snap, location: [...snap.location] }]);
      await fixture.whenStable();
      expect(fixture.nativeElement.querySelector('.leaflet-popup')).toBe(popup);
      expect(map.hasLayer(markers[0])).toBe(true);
    }
    expect(events).toEqual([]);
    expect(setView).not.toHaveBeenCalled();

    // A short map may pan far enough to exclude the selected photo's coordinates.
    fixture.componentRef.setInput('snaps', []);
    await fixture.whenStable();
    expect(map.hasLayer(markers[0])).toBe(true);
    expect(markers[0].isPopupOpen()).toBe(true);
    expect(events).toEqual([]);

    markers[0].closePopup();
    events.length = 0;
    fixture.componentRef.setInput('snaps', [{ ...snap }]);
    await fixture.whenStable();
    expect(markers[0].isPopupOpen()).toBe(false);
    expect(events).toEqual([]);

    fixture.componentRef.setInput('selectedSnap', { ...snap });
    await fixture.whenStable();
    expect(markers[0].isPopupOpen()).toBe(true);

    fixture.componentRef.setInput('snaps', []);
    await fixture.whenStable();
    fixture.componentRef.setInput('selectedSnap', undefined);
    await fixture.whenStable();
    expect(map.hasLayer(markers[0])).toBe(false);
  });

  it('updates changed markers, removes missing ones, and switches selection', async () => {
    const other: Snap = { ...snap, id: 'other', location: [50.01, 20.01] };
    const fixture = TestBed.createComponent(SnapsMapComponent);
    fixture.componentRef.setInput('snaps', [snap, other]);
    fixture.detectChanges();
    await fixture.whenStable();
    const map = fixture.componentInstance.mapComponent().leafletMap()!;
    const markers: Marker[] = [];
    map.eachLayer(layer => { if (layer instanceof Marker) markers.push(layer); });

    fixture.componentRef.setInput('selectedSnap', snap);
    await fixture.whenStable();
    fixture.componentRef.setInput('selectedSnap', other);
    await fixture.whenStable();
    expect(map.hasLayer(markers[0])).toBe(true);
    expect(map.hasLayer(markers[1])).toBe(true);
    expect(markers[0].isPopupOpen()).toBe(false);
    expect(markers[1].isPopupOpen()).toBe(true);

    fixture.componentRef.setInput('snaps', [{ ...other, imageUrl: 'updated.jpg' }]);
    await fixture.whenStable();
    expect(map.hasLayer(markers[0])).toBe(false);
    expect(map.hasLayer(markers[1])).toBe(false);
    const updated: Marker[] = [];
    map.eachLayer(layer => { if (layer instanceof Marker) updated.push(layer); });
    expect(updated).toHaveLength(1);
    expect(updated[0].isPopupOpen()).toBe(true);
    const content = updated[0].getPopup()!.getContent() as HTMLElement;
    expect(content.querySelector('a')?.getAttribute('href')).toBe('updated.jpg');

    fixture.componentRef.setInput('selectedSnap', undefined);
    await fixture.whenStable();
    expect(updated[0].isPopupOpen()).toBe(false);
  });

  it('renders the default SVG marker and opens the selected photo popup', async () => {
    const fixture = TestBed.createComponent(SnapsMapComponent);
    fixture.componentRef.setInput('snaps', [snap]);
    fixture.detectChanges();
    await fixture.whenStable();
    const icon = fixture.nativeElement.querySelector('img.leaflet-marker-icon') as HTMLImageElement;
    expect(icon.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);

    fixture.componentRef.setInput('selectedSnap', snap);
    await fixture.whenStable();
    const map = fixture.componentInstance.mapComponent().leafletMap()!;
    const markers: Marker[] = [];
    map.eachLayer(layer => { if (layer instanceof Marker) markers.push(layer); });
    expect(markers).toHaveLength(1);
    expect(markers[0].isPopupOpen()).toBe(true);
    expect(fixture.nativeElement.querySelector('.leaflet-popup-content a')?.getAttribute('href')).toBe('photo.jpg');
    expect(map.getCenter().lat).toBeCloseTo(50);
  });
});
