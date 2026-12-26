import { Component, computed, effect, inject, LOCALE_ID, OnDestroy, signal, viewChild } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { catchError, combineLatest, distinctUntilChanged, map, of, startWith, Subject, switchMap } from 'rxjs';
import {DefaultIcon, Icon, LatLngBounds, LayerGroup, Marker, Polyline} from 'leaflet';
import { MapComponent } from '../map/map.component';
import { Track } from '../tracks/track.model';
import { TrackService } from '../tracks/track.service';
import { TracksViewState } from '../tracks/tracks-view-state.service';
import { Snap } from '../snaps/snap.model';
import { SnapsService } from '../snaps/snaps.service';
import { SnapCardComponent } from '../snaps/snap-card.component';
import { createSnapMarker } from '../snaps/snap-marker';

const TRACK_SNAPS_MARGIN_METERS = 1_000;

@Component({
  selector: 'app-track',
  imports: [DatePipe, DecimalPipe, RouterLink, MatButtonModule, MatIconModule, MapComponent, SnapCardComponent],
  templateUrl: './track.component.html',
  styleUrl: './track.component.sass',
})
export class TrackComponent implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly trackService = inject(TrackService);
  private readonly snapsService = inject(SnapsService);
  private readonly viewState = inject(TracksViewState);
  private readonly retry$ = new Subject<void>();
  private readonly retrySnaps$ = new Subject<void>();
  private readonly mapComponent = viewChild(MapComponent);
  private readonly locale = inject(LOCALE_ID);
  private polyline: Polyline | undefined;
  private geoHashMarker: Marker | undefined;
  private snapMarkers: LayerGroup | undefined;

  readonly track = signal<Track | undefined>(undefined);
  readonly loading = signal(true);
  readonly error = signal<string | undefined>(undefined);
  readonly geoHashDescription = computed(() => {
    const geoHash = this.track()?.geoHash;
    if (!geoHash) return undefined;
    const [lat, lon] = geoHash.location;
    return `Geohash for ${geoHash.date} is ${lat.toFixed(6)}/${lon.toFixed(6)}`;
  });
  readonly snaps = signal<Snap[]>([]);
  readonly snapsLoading = signal(false);
  readonly snapsError = signal<string | undefined>(undefined);
  readonly visibleSnaps = computed(() => this.snaps()
    .filter(snap => this.isDuringActivity(snap))
    .slice(0, 4));
  readonly backQueryParams = this.viewState.selectedIds.length
    ? { selected: this.viewState.selectedIds.join(',') } : {};
  readonly distanceKm = computed(() => {
    const distance = this.track()?.distance;
    return distance != null && Number.isFinite(distance) && distance >= 0 ? distance / 1000 : undefined;
  });
  readonly duration = computed(() => {
    const track = this.track();
    if (!track) return undefined;
    const elapsed = Date.parse(track.endTime) - Date.parse(track.startTime);
    if (!Number.isFinite(elapsed) || elapsed < 0) return undefined;
    const minutes = Math.floor(elapsed / 60_000);
    const hours = Math.floor(minutes / 60);
    return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
  });

  constructor() {
    combineLatest([
      this.route.paramMap.pipe(map(params => params.get('id')!), distinctUntilChanged()),
      this.retry$.pipe(startWith(undefined)),
    ]).pipe(
      switchMap(([id]) => {
        this.loading.set(true);
        this.error.set(undefined);
        this.track.set(undefined);
        return this.trackService.getTrack(id).pipe(
          catchError((error: unknown) => {
            this.error.set(error instanceof HttpErrorResponse && error.status === 404
              ? 'This track could not be found.'
              : 'Could not load this track. Please try again.');
            return of(undefined);
          }),
        );
      }),
      takeUntilDestroyed(),
    ).subscribe(track => {
      this.track.set(track);
      this.loading.set(false);
    });

    combineLatest([
      toObservable(this.track),
      this.retrySnaps$.pipe(startWith(undefined)),
    ]).pipe(
      switchMap(([track]) => {
        this.snaps.set([]);
        this.snapsError.set(undefined);
        this.snapsLoading.set(false);
        const southWest = track?.boundingBox?.southWest?.location;
        const northEast = track?.boundingBox?.northEast?.location;
        if (!southWest || !northEast ||
            ![...southWest, ...northEast].every(Number.isFinite)) return of([]);
        const bounds = new LatLngBounds(southWest, northEast);
        if (!bounds.isValid()) return of([]);
        // Allow for differences between camera and track locations, even on short tracks.
        // Leaflet's toBounds takes the full width, so double the per-side margin.
        const searchBounds = bounds.getSouthWest().toBounds(2 * TRACK_SNAPS_MARGIN_METERS)
          .extend(bounds.getNorthEast().toBounds(2 * TRACK_SNAPS_MARGIN_METERS));
        this.snapsLoading.set(true);
        return this.snapsService.getSnaps(searchBounds).pipe(
          catchError(() => {
            this.snapsError.set('Could not load snaps. Please try again.');
            return of([]);
          }),
        );
      }),
      takeUntilDestroyed(),
    ).subscribe(snaps => {
      this.snaps.set(snaps);
      this.snapsLoading.set(false);
    });

    effect(() => {
      const map = this.mapComponent()?.leafletMap();
      const snaps = this.snaps();
      this.snapMarkers?.remove();
      this.snapMarkers = undefined;
      if (!map) return;
      this.snapMarkers = new LayerGroup(snaps.map(snap => createSnapMarker(snap, this.locale))).addTo(map);
    });

    effect(() => {
      const track = this.track();
      const map = this.mapComponent()?.leafletMap();
      this.polyline?.remove();
      this.polyline = undefined;
      this.geoHashMarker?.remove();
      this.geoHashMarker = undefined;
      if (!track || !map) return;
      const points = track.trackPoints.map(point => point.location as unknown as [number, number]);
      this.polyline = new Polyline(points, { color: 'DarkSlateGray', weight: 5 }).addTo(map);
      const bounds = this.polyline.getBounds();
      if (track.geoHash) {
        const label = this.geoHashDescription()!;
        const popup = document.createElement('span');
        popup.textContent = label;
        this.geoHashMarker = new Marker(track.geoHash.location, {
          icon: new DefaultIcon({ color: 'crimson' }),
          title: label,
          alt: label,
        }).bindPopup(popup).addTo(map);
        bounds.extend(track.geoHash.location);
      }
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 16 });
    });
  }

  retry(): void {
    this.retry$.next();
  }

  retrySnaps(): void {
    this.retrySnaps$.next();
  }

  private isDuringActivity(snap: Snap): boolean {
    const track = this.track();
    if (!track) return false;
    const taken = Date.parse(snap.dateTaken);
    return taken >= Date.parse(track.startTime) && taken <= Date.parse(track.endTime);
  }

  ngOnDestroy(): void {
    this.polyline?.remove();
    this.geoHashMarker?.remove();
    this.snapMarkers?.remove();
  }
}
