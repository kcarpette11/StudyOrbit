import { googleMapsEmbedUrl } from "./maps";

// The selected place on a live Google map. Loads only when scrolled into view.
export function PlaceMap({ place }: { place: { name: string; address: string | null; latitude: number; longitude: number } }) {
  return (
    <iframe
      className="so-map"
      title={`Map of ${place.name}`}
      src={googleMapsEmbedUrl(place)}
      loading="lazy"
      referrerPolicy="no-referrer-when-downgrade"
    />
  );
}
