import { memo, useEffect, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { Avatar, Btn, Icon } from "@/reusables/design";
import { getActiveAvatar } from "@/reusables/hooks/reusable";
import type { AuthenticationInterface, IRealmProfileInfo } from "@/reusables/vars/interfaces";
import { GetProfileInfo } from "@/reusables/hooks/requests";
import CachedImage from "@/app/reusables/cachers/CachedImage";
import { avoidLabels, casualTransports, transports, type Avoid, type Place, type Transport } from "./mapNavigation";
import { PlaceGlyph } from "./MapPlaces";
import type { useMapDirections } from "./useMapDirections";

const metersText = (value: number) => value < 1000 ? Math.round(value) + " m" : (value / 1000).toFixed(1) + " km";
const timeText = (value: number) => {
  const minutes = Math.max(1, Math.round(value / 60));
  return minutes >= 60 ? Math.floor(minutes / 60) + " hr " + minutes % 60 + " min" : minutes + " min";
};

export function MapControl({ icon, label, active, children, onClick }: {
  icon?: string; label: string; active?: boolean; children?: ReactNode;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  return <button type="button" className="mf-control mf-surface" aria-label={label} title={label}
    aria-pressed={active} onClick={onClick}>{icon && <Icon n={icon} />} {children}</button>;
}

export function Choice({ icon, leading, label, detail, selected, onClick }: {
  icon?: string; leading?: ReactNode; label: string; detail?: string; selected?: boolean; onClick: () => void;
}) {
  return <button type="button" className="mf-choice" aria-pressed={selected} onClick={onClick}>
    {leading ?? (icon && <span className="mf-choice-icon"><Icon n={icon} s={18} /></span>)}
    <span className="mf-choice-copy"><strong>{label}</strong>{detail && <small>{detail}</small>}</span>
    {selected && <Icon n="check_circle" s={17} />}
  </button>;
}

const Profile = memo(function Profile({ auth }: { auth: AuthenticationInterface }) {
  const avatar = getActiveAvatar(auth);
  const user = auth.user;
  const active = auth.active_entity_context?.is_switched ? auth.active_entity_context : null;
  const handle = active ? active.slug || active.id : user.username;
  const [realm, setRealm] = useState<IRealmProfileInfo | null>(null);
  useEffect(() => {
    if (!active?.id || !handle) return;
    let cancelled = false;
    void GetProfileInfo({ userID: handle }).then(({ data }) => {
      if (!cancelled && data?.data?.entity === active.id) setRealm(data.data);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [active?.id, handle]);
  const currentRealm = realm?.entity === active?.id ? realm : null;
  const name = active ? currentRealm?.name || avatar.name :
    [user.fullName?.firstName, user.fullName?.middleName, user.fullName?.lastName]
      .filter((part) => part && part !== "N/A").join(" ");
  const cover = active ? currentRealm?.cover_photo : user.coverphoto;
  return <>
    {cover && !["none", "N/A"].includes(cover) ? <CachedImage src={cover} className="mf-profile-cover" />
      : <div className="mf-profile-cover" />}
    <div className="mf-profile-avatar">
      <Avatar id={active?.id ?? user.userID} entityId={active?.id ?? user.entity_id} name={name || handle} src={avatar.src} size={34} />
    </div>
    <div className="mf-profile-text"><strong>{name || handle}</strong><small>@{handle} (You)</small></div>
  </>;
});

export function MapLocationOverlays({ auth, place, navigating, located, showProfile, showSpeed, speed, pinRef, selfRef, floatingPinRef, cardsRef, onPlace, onSelf }: {
  auth: AuthenticationInterface; place: Place | null; navigating: boolean; showProfile: boolean; showSpeed: boolean;
  located: boolean;
  speed: number | null; pinRef: RefObject<HTMLButtonElement>; selfRef: RefObject<HTMLButtonElement>;
  floatingPinRef: RefObject<HTMLSpanElement>; cardsRef: RefObject<HTMLDivElement>; onPlace: () => void; onSelf: () => void;
}) {
  const avatar = getActiveAvatar(auth);
  const [profileLoaded, setProfileLoaded] = useState(false);
  useEffect(() => {
    if (located && showProfile) setProfileLoaded(true);
  }, [located, showProfile]);
  return <div className="mf-markers">
    <button className="mf-destination" ref={pinRef} type="button" hidden title="Focus destination"
      aria-label="Focus destination" onClick={onPlace}>
      <span className="mf-destination-card mf-surface">
        <span className="mf-choice-icon">{place?.type && place.type !== "unknown"
          ? <PlaceGlyph type={place.type} size={20} />
          : <Icon n={place?.dropped ? "push_pin" : "flag"} s={20} />}</span>
        {!navigating && place && <span className="mf-destination-copy"><strong>{place.name}</strong><small>{place.address}</small></span>}
      </span>
    </button>
    <button className="mf-self mf-surface" ref={selfRef} type="button" hidden aria-label="Focus my location" onClick={onSelf}>
      <Avatar id={auth.active_entity_context?.is_switched ? auth.active_entity_context.id : auth.user.userID}
        entityId={auth.active_entity_context?.id ?? auth.user.entity_id}
        name={avatar.name} src={avatar.src} size={32} />
    </button>
    <span className="mf-floating-location-pin" ref={floatingPinRef} aria-hidden="true" hidden />
    <div className="mf-location-cards" ref={cardsRef} hidden>
      <div className="mf-location-speed mf-surface" data-visible={showSpeed}><span className="mf-speed-gauge" aria-hidden="true" />
        <strong>{speed != null ? Math.round(speed * 3.6) : "–"} km/h</strong></div>
      {profileLoaded && <div className="mf-profile mf-surface" data-visible={showProfile}><Profile auth={auth} /></div>}
    </div>
  </div>;
}

export function Instruction({ nav }: { nav: ReturnType<typeof useMapDirections> }) {
  const maneuver = nav.step?.maneuver;
  const icon = maneuver?.includes("left") ? "turn_left" : maneuver?.includes("right") ? "turn_right"
    : maneuver?.includes("roundabout") ? "roundabout_right" : maneuver === "arrive" ? "flag" : "straight";
  return <div className="mf-instruction mf-surface">
    <span className="mf-choice-icon"><Icon n={icon} s={24} /></span>
    <span className="mf-instruction-copy"><strong>{nav.step?.instruction ?? "Continue to your destination"}</strong>
      {nav.metersToStep != null && <small>In {metersText(nav.metersToStep)}</small>}</span>
  </div>;
}

export function MapDetailsPanel({ panelRef, label, className = "", children }: {
  panelRef: React.Ref<HTMLElement>; label: string; className?: string; children: ReactNode;
}) {
  return <section className={`mf-details mf-surface ${className}`} ref={panelRef} aria-label={label}>
    <div className="mf-sheet-handle" aria-hidden="true" />
    {children}
  </section>;
}

export function RoutePanel({ nav, panelRef, mode, driving, avoid, locationEnabled, hasLocation, locationError,
  onOptions, optionsOpen, onClose, onEnableLocation, onTransport, onOverview, onDirections, onStart, onEnd,
  itemDetails, placeMetadata, placeDetails, itemIcon, onSavePlace, savePlaceLabel, hideDestinationActions, bookmarkHeading,
}: {
  nav: ReturnType<typeof useMapDirections>; panelRef: RefObject<HTMLElement>;
  mode: Transport; driving: boolean; avoid: Avoid[];
  locationEnabled: boolean; hasLocation: boolean; locationError: string;
  onOptions: (event: MouseEvent<HTMLButtonElement>) => void; optionsOpen: boolean;
  onClose: () => void; onEnableLocation: () => void; onTransport: (transport: Transport) => void;
  onOverview: (index: number) => void; onDirections: () => void; onStart: () => void; onEnd: () => void;
  itemDetails?: ReactNode; placeMetadata?: ReactNode; placeDetails?: ReactNode; itemIcon?: ReactNode;
  onSavePlace?: () => void; savePlaceLabel?: string;
  hideDestinationActions?: boolean;
  bookmarkHeading?: { name: string; placeName: string };
}) {
  const { trip, displayedPlace, path, progress, preview, routes, selected } = nav;
  if (!displayedPlace) return null;
  const heading = !preview && !trip ? bookmarkHeading : undefined;
  const remaining = trip && path ? Math.max(0, 1 - (progress?.traveled ?? 0) / Math.max(1, path.total)) : 1;
  return <MapDetailsPanel panelRef={panelRef} label={trip ? "Navigation" : preview ? "Directions" : "Destination"}>
    <header>
      {!preview && !trip && itemIcon && <span className="mf-choice-icon">{itemIcon}</span>}
      <div><h2>{heading?.name ?? displayedPlace.name}</h2><small>{trip ? transports[mode].label
        : preview ? transports[mode].label + " · From your location" : heading?.placeName ?? displayedPlace.address}</small></div>
      {preview && !trip && <button type="button" className="mf-mini" title="Route options" aria-label="Route options"
        aria-expanded={optionsOpen} onClick={onOptions}><Icon n="tune" s={18} /></button>}
      {!trip && <button type="button" className="mf-mini" aria-label="Close destination" onClick={onClose}><Icon n="close" s={18} /></button>}
    </header>
    {trip ? <div className="mf-guidance-summary">
      <span><strong>{timeText(trip.route.duration_seconds * remaining)}</strong>
        <small>{metersText(trip.route.distance_meters * remaining)} remaining</small></span>
      <Btn type="button" variant="outline" iconL="close" onClick={onEnd}>End route</Btn>
    </div> : preview ? <>
      {!driving && <div className="mf-pills">{casualTransports.map((item) =>
        <button className="mf-pill" key={item} type="button" aria-pressed={mode === item}
          onClick={() => onTransport(item)}>{transports[item].label}</button>)}</div>}
      {avoid.length > 0 && <div className="mf-pills">{avoid.map((item) =>
        <span className="mf-pill" key={item}>{avoidLabels[item]}</span>)}</div>}
      {!hasLocation ? locationEnabled ? <p role="status">{locationError || "Waiting for your current location…"}</p>
        : <Btn type="button" block size="lg" iconL="location_on" onClick={onEnableLocation}>Enable location</Btn>
        : nav.error ? <><p role="alert">{nav.error}</p><Btn type="button" variant="outline" onClick={nav.retry}>Try again</Btn></>
        : nav.pending || !routes.length ? <div role="status">Finding routes…</div>
        : <>
          <div className="mf-route-list">{routes.map((route, index) => <button type="button" className="mf-route" key={index}
            aria-pressed={selected === index} onClick={() => onOverview(index)}>
            <Icon n={selected === index ? "radio_button_checked" : "radio_button_unchecked"} s={17} />
            <span><strong>{route.label || "Recommended"}</strong>
              <small>{[route.has_tolls ? "Has tolls" : "No tolls", route.uses_ferry && "Uses ferry"].filter(Boolean).join(" · ")}</small>
              {route.reason && index > 0 && <small>{route.reason}</small>}</span>
            <span><strong>{timeText(route.duration_seconds)}</strong><small>{metersText(route.distance_meters)}</small></span>
          </button>)}</div>
          <Btn type="button" iconL="near_me" block size="lg" onClick={onStart}>Start</Btn>
        </>}
    </> : <>
      {itemDetails}
      {placeMetadata}
      {!hideDestinationActions && <div className="mf-item-actions">
        <Btn type="button" iconL="directions" block size="lg" onClick={onDirections}>Directions</Btn>
        {onSavePlace && <Btn type="button" iconL={savePlaceLabel?.startsWith("Edit ") ? "bookmark" : "bookmark_border"}
          variant="soft" block size="lg" onClick={onSavePlace}>{savePlaceLabel ?? "Save place"}</Btn>}
      </div>}
      {placeDetails}
    </>}
  </MapDetailsPanel>;
}
