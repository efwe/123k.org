import {Component, inject, signal, viewChild} from '@angular/core';
import {MatGridListModule} from '@angular/material/grid-list';
import {SnapsMapComponent} from '../snaps/snaps-map.component';
import {SnapsComponent} from '../snaps/snaps.component';
import {LatLngBounds} from 'leaflet';
import {SnapsService} from '../snaps/snaps.service';
import {Snap} from '../snaps/snap.model';

@Component({
  selector: 'app-main',
  imports: [MatGridListModule, SnapsMapComponent, SnapsComponent],
  templateUrl: './main.html',
  styleUrl: './main.sass',
})
export class Main {
  private snapsService = inject(SnapsService);
  private readonly snapsMap = viewChild.required(SnapsMapComponent);

  snaps = signal<Snap[]>([]);
  selectedSnap = signal<Snap | undefined>(undefined);

  resetView() {
    this.selectedSnap.set(undefined);
    this.snapsMap().mapComponent().resetView();
  }

  onBoundsChange(bounds: LatLngBounds) {
    this.snapsService.getSnaps(bounds).subscribe(snaps => {
      this.snaps.set(snaps);
    });
  }

  onSnapSelected(snap: Snap) {
    this.selectedSnap.set(snap);
  }

  onClearSelection() {
    this.selectedSnap.set(undefined);
  }
}
