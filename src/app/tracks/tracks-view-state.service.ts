import { Injectable } from '@angular/core';
import { LatLngTuple } from 'leaflet';
import { Track } from './track.model';

/** Keeps the comparison ready when returning from a track's detail page. */
@Injectable({ providedIn: 'root' })
export class TracksViewState {
  selectedIds: string[] = [];
  tracks = new Map<string, Track>();
  viewport: { center: LatLngTuple; zoom: number } | undefined;
}
