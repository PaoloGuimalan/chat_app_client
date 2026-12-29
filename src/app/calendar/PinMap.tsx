import { useEffect, useRef, useState } from "react";
import { Map as MapLibre, Marker, NavigationControl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { LocateFixed, MapPin } from "lucide-react";
import { useTheme } from "@/reusables/design";
import { isPoint, readMapCache } from "@/app/tabs/mapfeed/mapNavigation";
import { resolveMapFeedStyle } from "@/app/tabs/mapfeed/useMapFeedAppearance";
import { Button, Info } from "./calendarUi";
import type { VenueChoice } from "./calendarApi";

const mapCenter: [number, number] = [120.9842, 14.5995];
const validCoordinate = (raw: string, limit: number) => raw.trim() !== "" && Number.isFinite(Number(raw)) && Math.abs(Number(raw)) <= limit;

export default function PinMap({ account, venue, onSelect }: {
  account: string;
  venue: VenueChoice | null;
  onSelect: (venue: VenueChoice) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre>();
  const markerRef = useRef<Marker>();
  const { theme } = useTheme();
  const [lat, setLat] = useState(venue?.input.latitude?.toFixed(5) ?? "");
  const [lng, setLng] = useState(venue?.input.longitude?.toFixed(5) ?? "");
  const [mapError, setMapError] = useState(false);
  const [locationError, setLocationError] = useState("");
  const valid = validCoordinate(lat, 90) && validCoordinate(lng, 180);
  const latitude = Number(lat);
  const longitude = Number(lng);

  useEffect(() => {
    if (!container.current) return;
    let map: MapLibre | undefined;
    const saved = readMapCache<unknown>("chatterloop:map-last-location:" + account);
    const existing = venue ? [venue.longitude, venue.latitude] : null;
    try {
      map = new MapLibre({
        container: container.current, style: resolveMapFeedStyle(theme, undefined, false).mapStyle,
        center: isPoint(existing) ? existing : isPoint(saved) ? saved : mapCenter,
        zoom: isPoint(existing) || isPoint(saved) ? 14 : 10, dragRotate: false, pitchWithRotate: false,
      });
      mapRef.current = map;
      map.addControl(new NavigationControl({ showCompass: false }), "top-right");
      map.on("click", ({ lngLat }) => {
        setLat(lngLat.lat.toFixed(5));
        setLng(lngLat.wrap().lng.toFixed(5));
      });
      map.on("error", () => { if (!map?.isStyleLoaded()) setMapError(true); });
      map.on("load", () => setMapError(false));
    } catch {
      setMapError(true);
    }
    return () => { markerRef.current?.remove(); markerRef.current = undefined; map?.remove(); mapRef.current = undefined; };
  }, [account, theme, venue]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !valid) {
      markerRef.current?.remove(); markerRef.current = undefined; return;
    }
    if (!markerRef.current) markerRef.current = new Marker({ color: "#b42a5d" }).setLngLat([longitude, latitude]).addTo(map);
    else markerRef.current.setLngLat([longitude, latitude]);
  }, [latitude, longitude, valid]);

  function centerMe() {
    setLocationError("");
    if (!navigator.geolocation) { setLocationError("Location is unavailable in this browser."); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => mapRef.current?.flyTo({
      center: [coords.longitude, coords.latitude], zoom: 15,
    }), () => setLocationError("Couldn’t find your location."), { timeout: 10_000 });
  }

  return <>
    <div className="ev-venue-map" ref={container} aria-label="Venue map. Click or tap the map to drop a pin." />
    <div className="ev-actions">
      <Button look="soft" icon={LocateFixed} onClick={centerMe} disabled={mapError}>Use my map location</Button>
      {locationError && <span className="ev-muted" role="alert">{locationError}</span>}
    </div>
    <p className="ev-muted">{mapError ? "The map couldn’t load. Enter coordinates to choose a location." : "Tap the map to place a pin, or enter coordinates."}</p>
    <div className="ev-fields">
      <label className="ev-field">Latitude<input inputMode="decimal" type="text" value={lat} onChange={(event) => setLat(event.target.value)} /></label>
      <label className="ev-field">Longitude<input inputMode="decimal" type="text" value={lng} onChange={(event) => setLng(event.target.value)} /></label>
    </div>
    {valid && <Info icon={MapPin} title="Dropped pin" detail={latitude.toFixed(5) + ", " + longitude.toFixed(5)} />}
    <div className="ev-actions ev-end"><Button look="primary" disabled={!valid} onClick={() => onSelect({
      name: "Dropped pin", detail: latitude.toFixed(5) + ", " + longitude.toFixed(5), latitude, longitude,
      input: { latitude, longitude },
    })}>Use this location</Button></div>
  </>;
}
