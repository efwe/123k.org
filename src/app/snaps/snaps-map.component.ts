import {
  Component,
  effect,
  inject,
  input,
  LOCALE_ID,
  OnDestroy,
  output,
  untracked,
  viewChild
} from '@angular/core';
import {LatLngBounds, LatLngExpression, LayerGroup, LeafletMap, Marker} from 'leaflet';
import {MapComponent} from '../map/map.component';
import {Snap} from './snap.model';
import {INITIAL_CENTER} from '../app.tokens';
import {createSnapMarker} from './snap-marker';

type SnapMarker = { marker: Marker; key: string };

@Component({
  selector: 'app-snaps-map',
  imports: [MapComponent],
  template: `
    <app-map [center]="center()" (boundsChange)="boundsChange.emit($event)" />
  `,
  styles: [],
})
export class SnapsMapComponent implements OnDestroy {
  mapComponent = viewChild.required(MapComponent);
  center = input<LatLngExpression>(inject(INITIAL_CENTER));
  snaps = input<Snap[]>([]);
  selectedSnap = input<Snap | undefined>(undefined);
  boundsChange = output<LatLngBounds>();

  clearSelection = output<void>();

  private markersLayer?: LayerGroup;
  private readonly markers = new Map<string, SnapMarker>();
  private readonly locale = inject(LOCALE_ID);
  private openedMarker?: Marker;

  private map?: LeafletMap;
  private mapListenersAttached = false;

  constructor() {
    effect(() => {
      const map = this.mapComponent().leafletMap();
      const snaps = this.snaps();

      if (map) {
        this.map = map;
        this.attachMapListenersOnce(map);

        this.renderMarkers(map, snaps);
        untracked(() => this.updateSelectedMarker(this.selectedSnap()));
      }
    });

    effect(() => {
      const map = this.mapComponent().leafletMap();
      const selected = this.selectedSnap();

      if (map) this.renderMarkers(map, untracked(this.snaps));
      if (map && selected) {
        map.setView(selected.location, 14, { animate: true });
      }
      this.updateSelectedMarker(selected, true);
    });
  }

  private attachMapListenersOnce(map: LeafletMap) {
    if (this.mapListenersAttached) return;
    this.mapListenersAttached = true;

    const clearOnUserAction = (e: unknown) => {
      // Leaflet usually sets `originalEvent` for user-triggered interactions (wheel, touch, etc.).
      // For programmatic setView/fitBounds it is typically absent.
      const originalEvent = (e as { originalEvent?: unknown } | undefined)?.originalEvent;
      if (originalEvent) {
        this.clearSelection.emit();
      }
    };

    map.on('zoomstart', clearOnUserAction);
    map.on('movestart', clearOnUserAction);
  }

  private updateSelectedMarker(selected: Snap | undefined, reopen = false) {
    if (!this.markersLayer) return;

    const found = selected ? this.markers.get(selected.id)?.marker : undefined;
    // A bounds response must not close/reopen the same popup (or undo a user's close).
    if (found === this.openedMarker && (!reopen || found?.isPopupOpen())) return;

    if (this.openedMarker) {
      this.openedMarker.closePopup();
      this.openedMarker = undefined;
    }

    if (found) {
      found.openPopup();
      this.openedMarker = found;
    }
  }

  private renderMarkers(map: LeafletMap, snaps: Snap[]): void {
    if (!this.markersLayer) {
      this.markersLayer = new LayerGroup().addTo(map);
    }

    // Popup autopanning can move its own anchor outside the fetched bounds on a short map.
    const selected = untracked(this.selectedSnap);
    if (selected && !snaps.some(snap => snap.id === selected.id)) {
      snaps = [...snaps, selected];
    }

    const ids = new Set(snaps.map(snap => snap.id));
    for (const [id, {marker}] of this.markers) {
      if (!ids.has(id)) {
        this.markersLayer.removeLayer(marker);
        this.markers.delete(id);
      }
    }

    for (const snap of snaps) {
      // Compare only data rendered by createSnapMarker, keeping unchanged Leaflet instances.
      const key = JSON.stringify([
        snap.location, snap.title, snap.imageUrl, snap.thumbNailUrl,
        snap.thumbNailWidth, snap.thumbNailHeight, snap.dateTaken,
      ]);
      const existing = this.markers.get(snap.id);
      if (existing?.key === key) continue;
      if (existing) this.markersLayer.removeLayer(existing.marker);
      const marker = createSnapMarker(snap, this.locale).addTo(this.markersLayer);
      this.markers.set(snap.id, {marker, key});
    }
  }

  ngOnDestroy(): void {
    if (this.map) {
      this.map.off('zoomstart');
      this.map.off('movestart');
    }
    if (this.markersLayer) {
      this.markersLayer.remove();
    }
    this.markers.clear();
  }
}
