import { TestBed } from '@angular/core/testing';
import { Circle, Marker, Rectangle } from 'leaflet';
import { of } from 'rxjs';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../app.routes';
import { GeoHashMapComponent } from './geo-hash-map.component';
import { GeoHashService } from './geo-hash.service';

describe('Geohashing map with Leaflet 2', () => {
  it.each([
    ['/geohashing', '/geohashing/50/20', 50, 20],
    ['/geohashing/49/11', '/geohashing/49/11', 49, 11],
  ])('opens %s at the requested graticule', async (url, expectedUrl, lat, lng) => {
    const getGeoHash = vi.fn(() => of(undefined));
    TestBed.configureTestingModule({ providers: [
      provideRouter(routes, withComponentInputBinding()),
      { provide: GeoHashService, useValue: { getGeoHash } },
    ] });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl(url, GeoHashMapComponent);
    expect(TestBed.inject(Router).url).toBe(expectedUrl);
    expect(component.graticule()).toEqual({ lat, lng });
    expect(component.mapCenter()).toEqual([lat + 0.5, lng + 0.5]);
    expect(getGeoHash).toHaveBeenLastCalledWith(lat, lng, expect.any(String));
  });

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
