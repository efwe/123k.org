import { TestBed } from '@angular/core/testing';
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
