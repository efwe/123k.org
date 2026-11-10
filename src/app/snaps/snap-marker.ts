import { formatDate } from '@angular/common';
import { Marker } from 'leaflet';
import { Snap } from './snap.model';

export function createSnapMarker(snap: Snap, locale: string): Marker {
  const popup = document.createElement('div');
  const link = document.createElement('a');
  link.href = snap.imageUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';

  const image = document.createElement('img');
  image.src = snap.thumbNailUrl;
  image.alt = snap.title;
  image.width = snap.thumbNailWidth;
  image.height = snap.thumbNailHeight;
  image.style.display = 'block';
  image.style.margin = '0 auto';
  link.append(image);
  popup.append(link);
  if (Number.isFinite(Date.parse(snap.dateTaken))) {
    popup.append(document.createTextNode(formatDate(snap.dateTaken, 'dd/MM/yyyy HH:mm', locale)));
  }

  return new Marker(snap.location).bindPopup(popup);
}
