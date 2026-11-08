import { ChangeDetectionStrategy, Component, computed, effect, inject, OnDestroy, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MapComponent } from '../map/map.component';
import { TrackService } from './track.service';
import { Track } from './track.model';
import { Map as LeafletMap, Polyline } from 'leaflet';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, distinctUntilChanged, EMPTY, filter, map, mergeMap, of, takeUntil, tap } from 'rxjs';

@Component({
  selector: 'app-tracks',
  imports: [DatePipe, MapComponent, MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './tracks.component.html',
  styleUrl: './tracks.component.sass',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TracksComponent implements OnDestroy {
  private trackService = inject(TrackService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  readonly mapComponent = viewChild.required(MapComponent);
  readonly tracks = signal<Track[]>([]);
  readonly selectedTracks = signal<Track[]>([]);
  readonly activeTrackId = signal<string | null>(null);
  readonly loadError = signal<string | undefined>(undefined);
  readonly selectedTrackIds = computed(() => new Set(this.selectedTracks().map(track => track.id)));
  private readonly activeTrack = computed(() =>
    this.selectedTracks().find(track => track.id === this.activeTrackId()),
  );
  private readonly polylines = new Map<string, Polyline>();
  private renderedMap: LeafletMap | undefined;
  private focusOnSelection = true;

  constructor() {
    this.trackService.findAll().pipe(takeUntilDestroyed()).subscribe(tracks => {
      this.tracks.set(tracks);
    });

    const trackId$ = this.route.paramMap.pipe(
      map(params => params.get('id')),
      distinctUntilChanged(),
    );

    trackId$.pipe(
      tap(id => {
        // Removing the active track updates its deep link without moving the map.
        this.focusOnSelection = this.router.currentNavigation()?.extras.info !== 'remove-track';
        this.activeTrackId.set(id);
        this.loadError.set(undefined);
        if (!id) {
          this.selectedTracks.set([]);
        }
      }),
      // Keep each requested selection, even when another track is clicked before it loads.
      mergeMap(id => {
        if (!id) return EMPTY;
        const cached = this.selectedTracks().find(track => track.id === id);
        return (cached ? of(cached) : this.trackService.getTrack(id)).pipe(
          takeUntil(trackId$.pipe(filter(currentId => currentId === null))),
          catchError(() => {
            if (this.activeTrackId() === id) {
              this.loadError.set('Could not load this track.');
            }
            return EMPTY;
          }),
        );
      }),
      takeUntilDestroyed(),
    ).subscribe(track => {
      this.selectedTracks.update(tracks =>
        tracks.some(selected => selected.id === track.id) ? tracks : [...tracks, track],
      );
    });

    effect(() => {
      const tracks = this.selectedTracks();
      const map = this.mapComponent().leafletMap();
      if (map !== this.renderedMap) {
        this.clearPolylines();
        this.renderedMap = map;
      }
      const selectedIds = new Set(tracks.map(track => track.id));
      for (const [id, polyline] of this.polylines) {
        if (!selectedIds.has(id)) {
          polyline.remove();
          this.polylines.delete(id);
        }
      }
      if (!map) return;
      for (const track of tracks) {
        if (this.polylines.has(track.id)) continue;
        const points = track.trackPoints.map(point => point.location as unknown as [number, number]);
        this.polylines.set(track.id, new Polyline(points, {
          color: 'DarkSlateGray',
          weight: 5,
        }).addTo(map));
      }
    });

    // Map movements do not change these dependencies, so panning and zooming stay free.
    effect(() => {
      const track = this.activeTrack();
      const map = this.mapComponent().leafletMap();
      if (!track || !map || !this.focusOnSelection) return;
      this.fitTrack(track, map);
    });
  }

  selectTrack(id: string): void {
    const track = this.activeTrack();
    const map = this.mapComponent().leafletMap();
    if (track?.id === id && map) {
      this.fitTrack(track, map);
      return;
    }
    this.router.navigate(['/tracks', id]);
  }

  removeTrack(id: string): void {
    this.selectedTracks.update(tracks => tracks.filter(track => track.id !== id));
    if (this.activeTrackId() === id) {
      const remaining = this.selectedTracks();
      const lastTrack = remaining[remaining.length - 1];
      this.router.navigate(lastTrack ? ['/tracks', lastTrack.id] : ['/tracks'], {
        info: 'remove-track',
      });
    }
  }

  private fitTrack(track: Track, map: LeafletMap): void {
    const points = track.trackPoints.map(point => point.location as unknown as [number, number]);
    const bounds = new Polyline(points).getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [24, 24], maxZoom: 16 });
    }
  }

  private clearPolylines(): void {
    for (const polyline of this.polylines.values()) {
      polyline.remove();
    }
    this.polylines.clear();
  }

  ngOnDestroy(): void {
    this.clearPolylines();
  }
}
