import { ChangeDetectionStrategy, Component, computed, effect, inject, OnDestroy, signal, viewChild } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { catchError, combineLatest, distinctUntilChanged, map, of, startWith, Subject, switchMap } from 'rxjs';
import { Polyline } from 'leaflet';
import { MapComponent } from '../map/map.component';
import { Track } from '../tracks/track.model';
import { TrackService } from '../tracks/track.service';
import { TracksViewState } from '../tracks/tracks-view-state.service';

@Component({
  selector: 'app-track',
  imports: [DatePipe, DecimalPipe, RouterLink, MatButtonModule, MatIconModule, MapComponent],
  templateUrl: './track.component.html',
  styleUrl: './track.component.sass',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrackComponent implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly trackService = inject(TrackService);
  private readonly viewState = inject(TracksViewState);
  private readonly retry$ = new Subject<void>();
  private readonly mapComponent = viewChild(MapComponent);
  private polyline: Polyline | undefined;

  readonly track = signal<Track | undefined>(undefined);
  readonly loading = signal(true);
  readonly error = signal<string | undefined>(undefined);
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

    effect(() => {
      const track = this.track();
      const map = this.mapComponent()?.leafletMap();
      this.polyline?.remove();
      this.polyline = undefined;
      if (!track || !map) return;
      const points = track.trackPoints.map(point => point.location as unknown as [number, number]);
      this.polyline = new Polyline(points, { color: 'DarkSlateGray', weight: 5 }).addTo(map);
      const bounds = this.polyline.getBounds();
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 16 });
    });
  }

  retry(): void {
    this.retry$.next();
  }

  ngOnDestroy(): void {
    this.polyline?.remove();
  }
}
