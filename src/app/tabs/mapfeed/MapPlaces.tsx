import { FaMapLocationDot } from "react-icons/fa6";
import { RiVerifiedBadgeFill } from "react-icons/ri";
import type { Place } from "./mapNavigation";

export const placeMarkerKey = (place: Place) => `place:${place.place_id}`;

export function PlaceBadge({ verified = false }: { verified?: boolean }) {
  const label = verified ? "Verified place" : "Unverified place";
  return <span className="mf-place-badge" title={label} role="img" aria-label={label}>
    <RiVerifiedBadgeFill size={13} color={verified ? "var(--brand)" : "var(--text-3)"} />
  </span>;
}

export function PlaceGlyph({ size = 21 }: { size?: number }) {
  return <FaMapLocationDot size={size} aria-hidden="true" />;
}

export function PlacePin({ place, selected, onClick }: { place: Place; selected: boolean; onClick: () => void }) {
  return <button type="button" className="mf-place-pin" data-item={placeMarkerKey(place)} title={place.name}
    aria-label={place.name} aria-pressed={selected} hidden onClick={onClick}>
    <PlaceGlyph />
    <PlaceBadge verified={place.is_verified} />
  </button>;
}

