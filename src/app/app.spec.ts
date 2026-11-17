import { TestBed } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatDialogHarness } from '@angular/material/dialog/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { firstValueFrom } from 'rxjs';
import { App } from './app';
import { appConfig } from './app.config';
import { SnapImageDialogComponent } from './snaps/snap-card.component';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { LatLng, Marker } from 'leaflet';
import { of } from 'rxjs';
import { Main } from './main/main';
import { SnapsMapComponent } from './snaps/snaps-map.component';
import { SnapsService } from './snaps/snaps.service';
import { GeoHashService } from './geohashing/geo-hash.service';
import { INITIAL_CENTER } from './app.tokens';
import { Snap } from './snaps/snap.model';

describe('Home link', () => {
  const snap: Snap = {
    id: 'photo', title: 'A photo', snapId: 1, secret: '', server: '',
    location: [49, 11], thumbNailUrl: 'thumbnail.jpg', thumbNailWidth: 100, thumbNailHeight: 75,
    previewUrl: 'preview.jpg', previewWidth: 640, previewHeight: 480,
    imageUrl: 'photo.jpg', imageWidth: 1000, imageHeight: 750, dateTaken: '2026-11-08',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
      ...appConfig.providers!,
      { provide: SnapsService, useValue: { getSnaps: () => of([snap]) } },
      { provide: GeoHashService, useValue: { getGeoHash: () => of(undefined) } },
    ] });
  });

  it.each(['/index', '/geohashing'])('returns to the initial view from %s on every click', async url => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    fixture.detectChanges();
    await router.navigateByUrl(url);
    await fixture.whenStable();
    const link = fixture.nativeElement.querySelector('.site-title') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/index');
    link.click();
    await fixture.whenStable();
    expect(router.url).toBe('/index');

    const main = fixture.debugElement.query(By.directive(Main)).componentInstance as Main;
    const snapsMap = fixture.debugElement.query(By.directive(SnapsMapComponent)).componentInstance as SnapsMapComponent;
    const map = snapsMap.mapComponent().leafletMap()!;
    map.options.zoomAnimation = false;
    const initialCenter = new LatLng(TestBed.inject(INITIAL_CENTER));
    for (let attempt = 0; attempt < 2; attempt++) {
      main.onSnapSelected(snap);
      await fixture.whenStable();
      map.stop().setView([10, 10], 5, { animate: false });
      await fixture.whenStable();
      expect(main.selectedSnap()).toBe(snap);

      link.click();
      await fixture.whenStable();
      expect(map.getCenter().equals(initialCenter)).toBe(true);
      expect(map.getZoom()).toBe(13);
      expect(main.selectedSnap()).toBeUndefined();
      map.eachLayer(layer => {
        if (layer instanceof Marker) expect(layer.isPopupOpen()).toBe(false);
      });
    }
  });
});

describe('Material overlays with the application providers', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
  });

  it('opens and closes the navigation menu without the legacy animation engine', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const menu = await loader.getHarness(MatMenuHarness);
    await menu.open();
    const items = await menu.getItems();
    expect(await Promise.all(items.map(item => item.getText()))).toEqual(['Snaps', 'Geohashing', 'Tracks']);
    await menu.close();
    expect(await menu.isOpen()).toBe(false);
  });

  it('opens and closes the photo dialog without the legacy animation engine', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const dialogRef = TestBed.inject(MatDialog).open(SnapImageDialogComponent, {
      data: { imageUrl: '/photo.jpg', title: '2026-11-08' },
    });
    await firstValueFrom(dialogRef.afterOpened());
    const loader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    const dialog = await loader.getHarness(MatDialogHarness);
    expect(await dialog.getTitleText()).toContain('2026');
    const close = await dialog.getHarness(MatButtonHarness.with({ text: 'Close' }));
    const closed = firstValueFrom(dialogRef.afterClosed());
    await close.click();
    await closed;
    expect(TestBed.inject(MatDialog).openDialogs).not.toContain(dialogRef);
    expect(await loader.hasHarness(MatDialogHarness)).toBe(false);
  });
});
