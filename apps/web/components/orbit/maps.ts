// Google Maps for a place found on OpenStreetMap, built from its name and
// address (or its coordinates when OpenStreetMap has no address).

type MapPlace = { name: string; address?: string | null; latitude?: number; longitude?: number };

function mapsQuery(place: MapPlace) {
  return place.address
    ? `${place.name}, ${place.address}`
    : place.latitude !== undefined && place.longitude !== undefined
      ? `${place.latitude},${place.longitude}`
      : place.name;
}

// A link that opens the place in Google Maps (the Maps app on phones), using
// Google's documented Maps URLs: https://developers.google.com/maps/documentation/urls/get-started
export function googleMapsUrl(place: MapPlace) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery(place))}`;
}

// A map to show in an iframe, with no API key.
// shortcut: Google doesn't document this output=embed form, so it may stop
// working; the Maps Embed API (free, needs a key) is the supported upgrade.
export function googleMapsEmbedUrl(place: MapPlace) {
  return `https://www.google.com/maps?q=${encodeURIComponent(mapsQuery(place))}&output=embed`;
}
