import {InjectionToken} from '@angular/core';
import {LatLng, LatLngExpression} from 'leaflet';

export const API_URL = new InjectionToken<string>('API_URL');
export const CHECINY = new LatLng(50.799461, 20.465209);
export const SCHWABACH = new LatLng(49.310417, 11.024885);

export const INITIAL_CENTER = new InjectionToken<LatLngExpression>('INITIAL_CENTER', {
  factory: () => CHECINY
});
export const GEOHASH_CENTERS = new InjectionToken<LatLngExpression[]>('GEOHASH_CENTERS', {
  factory: () => [CHECINY, SCHWABACH]
});
