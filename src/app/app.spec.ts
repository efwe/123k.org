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
