import { Routes } from '@angular/router';
import { TracksComponent } from './tracks/tracks.component';

export const routes: Routes = [
  { path: '', redirectTo: 'index', pathMatch: 'full' },
  {
    path: 'index',
    loadComponent: () => import('./main/main').then((m) => m.Main),
  },
  {
    path: 'geohashing',
    loadComponent: () =>
      import('./geohashing/geo-hash-map.component').then((m) => m.GeoHashMapComponent),
  },
  {
    path: 'geohashing/:lat/:lng',
    loadComponent: () =>
      import('./geohashing/geo-hash-map.component').then((m) => m.GeoHashMapComponent),
  },
  {
    // One route keeps the map and selections alive across /tracks and /tracks/:id.
    matcher: segments => {
      if (segments[0]?.path !== 'tracks' || segments.length > 2) return null;
      return {
        consumed: segments,
        posParams: segments[1] ? { id: segments[1] } : undefined,
      };
    },
    component: TracksComponent,
  },
];
