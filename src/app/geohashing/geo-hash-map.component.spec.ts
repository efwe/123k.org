import { TestBed } from '@angular/core/testing';
import { Circle, Marker, Rectangle } from 'leaflet';
import { of } from 'rxjs';
import { GeoHashMapComponent } from './geo-hash-map.component';
import { GeoHashService } from './geo-hash.service';

describe('Geohashing map with Leaflet 2', () => {
  it('renders custom markers, graticules, circles, popups, and forecast/global overlays', async () => {
    TestBed.configureTestingModule({ providers: [{
      provide: GeoHashService,
      useValue: {
        getGeoHash: vi.fn(() => of({ location: [50.2, 20.3], date: '2026-11-08', djia: '12345.67' })),
        getForecast: vi.fn(() => of([{ date: '2026-11-09', latFraction: 0.4, lonFraction: 0.5 }])),
        getGlobalHash: vi.fn(() => of({ location: [10, 30] })),
      },
    }] });
    const fixture = TestBed.createComponent(GeoHashMapComponent);
    fixture.componentRef.setInput('lat', '50');
    fixture.componentRef.setInput('lng', '20');
    fixture.detectChanges();
    await fixture.whenStable();
    const map = fixture.componentInstance.mapComponent().leafletMap()!;
    function count(type: typeof Marker | typeof Circle | typeof Rectangle): number {
      let result = 0;
      map.eachLayer(layer => { if (layer instanceof type) result++; });
      return result;
    }
    expect(count(Marker)).toBe(9);
    expect(count(Rectangle)).toBe(9);
    expect(count(Circle)).toBe(2);
    expect(fixture.nativeElement.querySelector('.leaflet-popup-content')?.textContent).toContain('GeoHash:');
    const icon = fixture.nativeElement.querySelector('img.leaflet-marker-icon') as HTMLImageElement;
    expect(icon.getAttribute('src')).toBe('pin-target.png');

    fixture.componentInstance.onForecastClick();
    expect(count(Marker)).toBe(18);
    fixture.componentInstance.onForecastClick();
    expect(count(Marker)).toBe(9);
    fixture.componentInstance.onGlobeClick();
    expect(count(Marker)).toBe(10);
    fixture.componentInstance.onGlobeClick();
    expect(count(Marker)).toBe(9);
  });
});
