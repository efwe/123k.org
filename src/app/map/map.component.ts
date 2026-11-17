import {
  AfterViewInit,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  OnDestroy,
  output,
  signal,
  untracked,
  viewChild
} from '@angular/core';
import {LatLngBounds, LatLngExpression, LeafletMap, TileLayer} from 'leaflet';
import {INITIAL_CENTER} from '../app.tokens';


@Component({
  selector: 'app-map',
  imports: [],
  template: `
    <div #mapContainer class="map-container"></div>
  `,
  styles: [`
    :host
      display: block
      height: 100%
      width: 100%

    .map-container
      height: 100%
      width: 100%
  `],
})
export class MapComponent implements OnDestroy, AfterViewInit {
  private readonly initialZoom = 13;
  private map = signal<LeafletMap | undefined>(undefined);
  private _bounds = signal<LatLngBounds | undefined>(undefined);
  private mapContainer = viewChild.required<ElementRef<HTMLDivElement>>('mapContainer');

  center = input<LatLngExpression>(inject(INITIAL_CENTER));
  boundsChange = output<LatLngBounds>();

  readonly leafletMap = this.map.asReadonly();
  readonly bounds = this._bounds.asReadonly();

  resetView(): void {
    this.map()?.stop().setView(this.center(), this.initialZoom, { animate: false });
  }

  constructor() {
    effect(() => {
      const c = this.center();
      // initMap already applies the initial center. React only to later input changes,
      // so map readiness cannot overwrite a track's fitted bounds.
      const m = untracked(this.map);
      if (m) {
        m.setView(c, m.getZoom());
      }
    });
  }

  ngAfterViewInit(): void {
    if (!this.map()) {
      this.initMap();
    }
  }

  private initMap(): void {
    const m = new LeafletMap(this.mapContainer().nativeElement).setView(this.center(), this.initialZoom);

    new TileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);

    m.on('moveend', () => {
      const b = m.getBounds();
      this._bounds.set(b);
      this.boundsChange.emit(b);
    });

    this.map.set(m);

    // Initial
    const initialBounds = m.getBounds();
    this._bounds.set(initialBounds);
    this.boundsChange.emit(initialBounds);
  }

  ngOnDestroy(): void {
    const m = this.map();
    if (m) {
      m.remove();
    }
  }
}
