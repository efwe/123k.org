import { ChangeDetectionStrategy, Component, computed, effect, inject, OnDestroy, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MapComponent } from '../map/map.component';
import { INITIAL_CENTER } from '../app.tokens';
import { TrackService } from './track.service';
import { Track } from './track.model';
import { TracksViewState } from './tracks-view-state.service';
import { LatLngExpression, Map as LeafletMap, Polyline } from 'leaflet';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, distinctUntilChanged, EMPTY, map, merge, switchMap, tap } from 'rxjs';

@Component({
  selector: 'app-tracks',
  imports: [DatePipe, MapComponent, MatButtonModule, MatIconModule, MatTooltipModule, RouterLink],
  templateUrl: './tracks.component.html',
  styleUrl: './tracks.component.sass',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TracksComponent implements OnDestroy {
  private trackService = inject(TrackService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private viewState = inject(TracksViewState);

  readonly mapComponent = viewChild.required(MapComponent);
  readonly mapCenter: LatLngExpression;
  readonly tracks = signal<Track[]>([]);
  private readonly selectedIds = signal<string[]>([]);
  private readonly loadedTracks = signal(new Map(this.viewState.tracks));
  readonly selectedTracks = computed(() => this.selectedIds()
    .map(id => this.loadedTracks().get(id))
    .filter((track): track is Track => !!track));
  readonly activeTrackId = computed(() => this.selectedIds().at(-1) ?? null);
  readonly loadError = signal<string | undefined>(undefined);
  readonly selectedTrackIds = computed(() => new Set(this.selectedIds()));
  private readonly activeTrack = computed(() => this.loadedTracks().get(this.activeTrackId() ?? ''));
  private readonly polylines = new Map<string, Polyline>();
  private renderedMap: LeafletMap | undefined;
  private focusOnSelection = true;
  private readonly saveViewport = () => {
    const map = this.renderedMap;
    if (!map) return;
    const center = map.getCenter();
    this.viewState.viewport = { center: [center.lat, center.lng], zoom: map.getZoom() };
  };

  constructor() {
    const initialIds = this.readSelectedIds(this.route.snapshot.queryParamMap.get('selected'));
    const restoredView = JSON.stringify(initialIds) === JSON.stringify(this.viewState.selectedIds)
      ? this.viewState.viewport : undefined;
    this.mapCenter = restoredView?.center ?? inject(INITIAL_CENTER);
    let initialNavigation = true;

    this.trackService.findAll().pipe(takeUntilDestroyed()).subscribe(tracks => {
      this.tracks.set([...tracks].sort((a, b) =>
        (Date.parse(b.startTime) || 0) - (Date.parse(a.startTime) || 0),
      ));
    });

    this.route.queryParamMap.pipe(
      map(params => this.readSelectedIds(params.get('selected'))),
      distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
      tap(ids => {
        this.focusOnSelection = !(initialNavigation && restoredView)
          && this.router.currentNavigation()?.extras.info !== 'remove-track';
        initialNavigation = false;
        this.selectedIds.set(ids);
        this.viewState.selectedIds = ids;
        this.loadError.set(undefined);
      }),
      // A changed selection cancels removed requests and keeps loading every selected track.
      switchMap(ids => merge(...ids.filter(id => !this.loadedTracks().has(id)).map(id =>
        this.trackService.getTrack(id).pipe(
          catchError(() => {
            this.loadError.set('Could not load a selected track.');
            return EMPTY;
          }),
        ),
      ))),
      takeUntilDestroyed(),
    ).subscribe(track => {
      this.loadedTracks.update(tracks => new Map(tracks).set(track.id, track));
      this.viewState.tracks.set(track.id, track);
    });

    effect(() => {
      const tracks = this.selectedTracks();
      const map = this.mapComponent().leafletMap();
      if (map !== this.renderedMap) {
        this.renderedMap?.off('moveend', this.saveViewport);
        this.clearPolylines();
        this.renderedMap = map;
        map?.on('moveend', this.saveViewport);
        if (map && restoredView) {
          map.setView(restoredView.center, restoredView.zoom, { animate: false });
        }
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
          color: 'DarkSlateGray', weight: 5,
        }).addTo(map));
      }
    });

    effect(() => {
      const track = this.activeTrack();
      const map = this.mapComponent().leafletMap();
      if (track && map && this.focusOnSelection) this.fitTrack(track, map);
    });
  }

  selectTrack(id: string): void {
    const track = this.activeTrack();
    const map = this.mapComponent().leafletMap();
    if (track?.id === id && map) {
      this.fitTrack(track, map);
      return;
    }
    // The last ID identifies the track to focus, including when revisiting a selection.
    this.updateSelection([...this.selectedIds().filter(selected => selected !== id), id]);
  }

  removeTrack(id: string): void {
    this.updateSelection(this.selectedIds().filter(selected => selected !== id), 'remove-track');
  }

  private updateSelection(ids: string[], info?: string): void {
    this.router.navigate(['/tracks'], {
      queryParams: { selected: ids.length ? ids.join(',') : null },
      queryParamsHandling: 'merge',
      info,
    });
  }

  private readSelectedIds(value: string | null): string[] {
    return [...new Set(value?.split(',').filter(Boolean) ?? [])];
  }

  private fitTrack(track: Track, map: LeafletMap): void {
    const points = track.trackPoints.map(point => point.location as unknown as [number, number]);
    const bounds = new Polyline(points).getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 16 });
  }

  private clearPolylines(): void {
    for (const polyline of this.polylines.values()) polyline.remove();
    this.polylines.clear();
  }

  ngOnDestroy(): void {
    this.renderedMap?.off('moveend', this.saveViewport);
    this.clearPolylines();
  }
}
