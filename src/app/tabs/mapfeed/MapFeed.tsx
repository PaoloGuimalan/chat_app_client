import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LngLat, Map as LibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useDispatch, useSelector } from "react-redux";
import { Link, useSearchParams } from "react-router-dom";
import { Btn, Icon, useTheme } from "@/reusables/design";
import { persistSettings } from "@/reusables/hooks/localforagehelper";
import type { AuthenticationInterface, ICoordinatesAnchor, IUserSettings } from "@/reusables/vars/interfaces";
import { SET_USER_SETTINGS } from "@/redux/types";
import {
  angleDelta, avoidLabels, casualTransports, clamp, distance, drivingTransports, followZoom,
  isPoint, mapRequestError, pointOf, readMapCache, readMarkerFocusTransition, searchPlaces, transports, writeMapCache,
  type Avoid, type Focus, type Place, type Point, type Route, type Transport,
} from "./mapNavigation";
import { animateMarkerFocus, drawLocation, drawRoutes, installMapLayers, pitch3D, roadPosition, screenPoint, showBuildings, showFlatLocation, showRouteOverview } from "./mapRenderer";
import { useMapDirections } from "./useMapDirections";
import { useMapFeedAppearance } from "./useMapFeedAppearance";
import { Choice, MapControl, MapLocationOverlays, RoutePanel, Instruction } from "./MapFeedWidgets";
import { ItemDetails, ItemPin, MapItemsPanel, SavePlacePanel, SourceAvatar, SourceName } from "./MapItemsWidgets";
import { getPlaceDetails, isMapItem, useViewportItems, type MapItem, type EventMapPin } from "./mapItems";
import { placeMarkerKey, placeSearchGroups, PinArt, PlaceBookmarkBadge, PlaceBookmarkDetails, PlaceGlyph, PlaceMetadata, PlacePin, PlaceSearchIcon } from "./MapPlaces";
import { EventPin, EventPlacePanel } from "./EventMapContent";
import { calendarApi, useCalendarAvailability } from "@/app/calendar/calendarApi";
import "./mapFeed.css";

const initialPoint: Point = [120.9842, 14.5995];
const pinHeadLift = 23;
const focusLabels = { free: "Free Roam", follow: "Follow", auto: "Auto Focus" };
const focusIcons = { free: "location_searching", follow: "my_location", auto: "center_focus_strong" };
const focusNext: Record<Focus, Focus> = { auto: "free", free: "follow", follow: "auto" };
const duration = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 450;
const compactLandscape = () => window.matchMedia("(orientation: landscape) and (max-height: 519px)").matches;
type VenuePoint = Pick<Place, "latitude" | "longitude" | "place_id">;
const venuePoint = (venue: VenuePoint) => `${venue.latitude.toFixed(6)},${venue.longitude.toFixed(6)}`;
const sameVenue = (first: VenuePoint, second: VenuePoint) =>
  Boolean(first.place_id && first.place_id === second.place_id) || venuePoint(first) === venuePoint(second);
interface Menu {
  kind: "mode" | "transport" | "options" | "pin" | "info";
  anchor?: HTMLElement;
  pin?: Place;
  point?: { x: number; y: number };
}
interface StateShape {
  authentication: AuthenticationInterface;
  usersettings: IUserSettings;
  rawcoordinates: ICoordinatesAnchor | null;
}
interface Props { locationError: string; mobile: boolean; scopeHandle?: string }

export default function MapFeed(props: Props) {
  const auth = useSelector((state: StateShape) => state.authentication);
  return <MapFeedContent key={(auth.active_entity_context?.id ?? auth.user.entity_id) + ":" + (props.scopeHandle ?? "")}
    auth={auth} {...props} />;
}

function MapFeedContent({ auth, locationError, mobile, scopeHandle }: Props & { auth: AuthenticationInterface }) {
  const dispatch = useDispatch();
  const settings = useSelector((state: StateShape) => state.usersettings);
  const gps = useSelector((state: StateShape) => state.rawcoordinates);
  const enabled = settings.map_feed_access.enable_location;
  const location = enabled && gps?.timestamp && gps.referenceID === auth.user.userID && isPoint(pointOf(gps)) ? gps : null;
  const account = auth.user.entity_id;
  const nav = useMapDirections(account, location);
  const { trip, displayedPlace, preview, routes, selected, progress, path } = nav;
  const { theme } = useTheme();
  const appearance = useMapFeedAppearance(theme, true);
  const [threeD, setThreeD] = useState(false);
  const showFloatingPin = threeD && appearance.locationMarker3D;
  const [focus, setFocus] = useState<Focus>("auto");
  const [paused, setPaused] = useState(false);
  const [profile, setProfile] = useState(() => readMapCache<boolean>("chatterloop:map-profile") ?? true);
  const [speed, setSpeed] = useState(settings.map_feed_access.toggleSpeed);
  const [transport, setTransport] = useState<Transport>("walk");
  const [avoid, setAvoid] = useState<Avoid[]>([]);
  const [eventPinId, setEventPinId] = useState<string | null>(null);
  const [linkedPin, setLinkedPin] = useState<EventMapPin | null>(null);
  const [selectedVenue, setSelectedVenue] = useState<Place | null>(null);
  const [eventParams] = useSearchParams();
  const { availability: calendarAvailability } = useCalendarAvailability();
  const linkedEventId = eventParams.get("event");
  const linkedOccurrence = eventParams.get("occurrence");
  const mode = trip?.transport ?? transport;
  const driving = drivingTransports.includes(mode);
  const showSpeed = driving && speed;
  const inspecting = Boolean((displayedPlace || eventPinId) && !trip);
  const strict = focus === "follow" && enabled && !inspecting;
  const [menu, setMenu] = useState<Menu | null>(null);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [searchError, setSearchError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const searchOpen = searching && query.trim() !== "" && !trip;
  const [styleRevision, setStyleRevision] = useState(0);
  const [mapError, setMapError] = useState("");
  const [itemsOpen, setItemsOpen] = useState(Boolean(scopeHandle));
  const [savingPlace, setSavingPlace] = useState(false);
  const [itemRevision, setItemRevision] = useState(0);
  const [placeDetails, setPlaceDetails] = useState<Place | null>(null);
  const [, resized] = useState(0);

  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const pinMarker = useRef<HTMLButtonElement>(null);
  const selfMarker = useRef<HTMLButtonElement>(null);
  const floatingPin = useRef<HTMLSpanElement>(null);
  const cards = useRef<HTMLDivElement>(null);
  const map = useRef<LibreMap | null>(null);
  const itemMarkers = useRef<HTMLDivElement>(null);
  const savePanel = useRef<HTMLElement>(null);
  const viewportItems = useViewportItems(styleRevision ? map.current : null, scopeHandle,
    `${itemRevision}:${trip?.place.place_id ?? ""}`, calendarAvailability === "enabled");
  const eventDestination = displayedPlace?.event_destination;
  const explicitVenue = displayedPlace && selectedVenue && sameVenue(displayedPlace, selectedVenue) ? displayedPlace : null;
  const venueEvents = useMemo(() => {
    const markers = new Map(viewportItems.eventPins.map((pin) => [pin.id, pin]));
    if (linkedPin && (eventPinId === linkedPin.id || eventDestination?.pin_id === linkedPin.id) && !markers.has(linkedPin.id)) {
      markers.set(linkedPin.id, linkedPin);
    }
    return markers;
  }, [viewportItems.eventPins, linkedPin, eventPinId, eventDestination]);
  const eventPins = useMemo(() => explicitVenue ? new Map(Array.from(venueEvents).filter(([id, pin]) =>
    id === eventDestination?.pin_id || !sameVenue(pin, explicitVenue))) : venueEvents, [venueEvents, explicitVenue, eventDestination]);
  const eventVenueIds = useMemo(() => new Set(Array.from(venueEvents.values(), (pin) => pin.place_id)), [venueEvents]);
  const eventVenuePoints = useMemo(() => new Set(Array.from(venueEvents.values(), venuePoint)), [venueEvents]);
  const coveredByEvent = (place: Place) => Boolean(place.place_id && eventVenueIds.has(place.place_id)) || eventVenuePoints.has(venuePoint(place));
  const selectedEventPin = eventPinId && (!searchOpen || !mobile) ? eventPins.get(eventPinId) : undefined;
  const selectedItem = isMapItem(displayedPlace) ? displayedPlace : undefined;
  const focusedPlace = selectedItem?.place ?? (displayedPlace?.place_id ? displayedPlace : null);
  const focusedPlaceId = focusedPlace?.place_id;
  const actorId = auth.active_entity_context?.id ?? account;
  useEffect(() => {
    if (!focusedPlaceId) return;
    const controller = new AbortController();
    void getPlaceDetails(focusedPlaceId, controller.signal, scopeHandle).then((place) => {
      if (!controller.signal.aborted) setPlaceDetails(place);
    }).catch(() => {});
    return () => controller.abort();
  }, [focusedPlaceId, itemRevision, scopeHandle]);
  const placePins = useMemo(() => {
    const visible = new Map(viewportItems.places.map((place) => [placeMarkerKey(place), place]));
    if (focusedPlace) {
      const key = placeMarkerKey(focusedPlace);
      const detail = placeDetails?.place_id === focusedPlace.place_id ? placeDetails : undefined;
      visible.set(key, visible.get(key) ?? detail ?? focusedPlace);
    }
    const localBookmarks = [...viewportItems.items, ...(selectedItem ? [selectedItem] : [])];
    for (const item of localBookmarks) {
      if (!item.place_id || !item.can_edit || item.source.entity_id !== actorId || item.source.realm_type === "community") continue;
      const key = placeMarkerKey(item);
      const place = visible.get(key);
      if (place) visible.set(key, { ...place, is_saved_by_viewer: true, personal_bookmark_icon: item.use_custom_place_icon ? item.icon : null });
    }
    return visible;
  }, [viewportItems.places, viewportItems.items, selectedItem, focusedPlace, placeDetails, actorId]);
  const { pins, mainPlaces } = useMemo(() => {
    const items = new Map(viewportItems.items.map((item) => [item.id, item]));
    if (selectedItem) items.set(selectedItem.id, selectedItem);
    const mainPlaces = new Set<string>();
    for (const item of items.values()) {
      const key = placeMarkerKey(item);
      if (!item.place_id || !placePins.has(key)) continue;
      if (item.source.type === "user" && item.can_edit && item.priority === "main") mainPlaces.add(key);
      items.delete(item.id);
    }
    return { pins: items, mainPlaces };
  }, [viewportItems.items, selectedItem, placePins]);
  const ownBookmark = focusedPlaceId && viewportItems.items.find((item) =>
    item.place_id === focusedPlaceId && item.can_edit && item.source.entity_id === actorId);
  const communitySource = scopeHandle && viewportItems.source?.realm_type === "community" ? viewportItems.source : undefined;
  const communityBookmark = focusedPlaceId && communitySource && viewportItems.items.find((item) =>
    item.place_id === focusedPlaceId && item.source.entity_id === communitySource.entity_id);
  const resolvedPlace = focusedPlace && placePins.get(placeMarkerKey(focusedPlace));
  const bookmark = selectedItem || communityBookmark || ownBookmark;
  const savedName = bookmark ? bookmark.name.trim() : "";
  const bookmarkHeading = resolvedPlace && savedName && savedName !== resolvedPlace.name.trim()
    ? { name: savedName, placeName: resolvedPlace.name } : undefined;
  const editableBookmark = selectedItem || (communityBookmark && communityBookmark.can_edit ? communityBookmark : ownBookmark);
  const sharedDetails = (!selectedItem || selectedItem.source.type === "realm" || resolvedPlace?.is_saved_by_viewer ||
    resolvedPlace?.realm_bookmarks || resolvedPlace?.connection_bookmarks) && resolvedPlace;
  const rendered = useRef<Point | null>(null);
  const animation = useRef(0);
  const focusedMarker = useRef<Point>();
  const markerTransition = useRef<() => void>();
  const cameraGesture = useRef(false);
  const pauseUntil = useRef(0);
  const lastCameraFix = useRef<number>();
  const appliedStyle = useRef<typeof appearance.mapStyle>();
  const lastFit = useRef<{ route?: Route; place?: Place }>();
  const storedPoint = useMemo(() => {
    const saved = readMapCache<unknown>("chatterloop:map-last-location:" + account);
    return isPoint(saved) ? saved : initialPoint;
  }, [account]);
  const drawnRoutes = useMemo(() => trip ? [trip.route] : routes, [trip, routes]);
  const traveled = useMemo(() => progress && path ? [...path.points.slice(0, progress.index + 1), progress.point] : undefined, [path, progress]);
  const markerPlace = displayedPlace && (selectedItem || focusedPlace || (!explicitVenue && coveredByEvent(displayedPlace))) ? null : displayedPlace;
  const live = useRef({ focus, inspecting, enabled, threeD, markerPlace, profile, showSpeed, trip, appearance, mobile, pins, placePins, eventPins, eventPinId, mainPlaces, selectedItem, savingPlace, displayedPlace });
  live.current = { focus, inspecting, enabled, threeD, markerPlace, profile, showSpeed, trip, appearance, mobile, pins, placePins, eventPins, eventPinId, mainPlaces, selectedItem, savingPlace, displayedPlace };

  function stopMarkerTransition() {
    markerTransition.current?.();
    markerTransition.current = undefined;
  }

  function save(update: Partial<IUserSettings["map_feed_access"]>) {
    const next = { ...settings, map_feed_access: { ...settings.map_feed_access, ...update } };
    dispatch({ type: SET_USER_SETTINGS, payload: { usersettings: next } });
    void persistSettings(account, next);
  }

  function selectTransport(next: Transport) {
    if (next === transport || trip) return;
    const compatible = next === "drive" ? avoid : avoid.filter((item) => item === "ferries");
    setTransport(next);
    setAvoid(compatible);
    nav.setOptions({ transport: next, avoid: compatible });
  }

  function selectPlace(place: Place, fromSearch = false) {
    setSelectedVenue(fromSearch ? place : null);
    setEventPinId(null);
    setItemsOpen(false);
    setSavingPlace(false);
    setSearching(false);
    setMenu(null);
    setQuery(place.dropped ? "" : place.name);
    nav.selectPlace(place);
  }
  function selectItem(item: MapItem, fromSavedList = false) {
    setSelectedVenue(fromSavedList ? item : null);
    setEventPinId(null);
    setItemsOpen(false);
    setSavingPlace(false);
    setSearching(false);
    setMenu(null);
    setQuery("");
    nav.selectPlace(item);
  }

  function applySavedItem(item: MapItem, editedPlace: Place) {
    viewportItems.applyItemChange(item.id, item);
    setItemRevision((value) => value + 1);
    const current = live.current;
    if (current.trip) return;

    const editorIsCurrent = current.savingPlace && current.displayedPlace === editedPlace;
    if (current.selectedItem?.id === item.id) {
      if (editorIsCurrent) setSavingPlace(false);
      lastFit.current = { ...lastFit.current, place: item };
      nav.updatePlace(item);
    } else if (editorIsCurrent) selectItem(item);
  }

  function removeSavedItem(item: MapItem) {
    viewportItems.applyItemChange(item.id);
    setItemRevision((value) => value + 1);
    if (live.current.trip || live.current.selectedItem?.id !== item.id) return;
    setSavingPlace(false);
    nav.selectPlace(null);
    setQuery("");
    setItemsOpen(true);
  }
  const selectPlaceRef = useRef(selectPlace);
  selectPlaceRef.current = selectPlace;

  function updateOverlays() {
    const renderer = map.current;
    if (!renderer || !root.current) return;
    const current = live.current;
    const { clientWidth: width, clientHeight: height } = root.current;
    const sheet = current.mobile && !compactLandscape() ? (savePanel.current ?? panel.current)?.offsetHeight ?? 0 : 0;
    const viewport = { left: 25, right: width - 26, top: Math.min(height * 0.31, (tools.current?.offsetHeight ?? 0) + 35), bottom: height - sheet - 24 };
    const usable = viewport.bottom > viewport.top;
    const mapBounds = { left: 0, right: width, top: 0, bottom: height };
    const rect = root.current.getBoundingClientRect();
    const obstacles = [controls.current, panel.current, savePanel.current].flatMap((element) => {
      if (!element) return [];
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return [{ left: left - rect.left, right: right - rect.left, top: top - rect.top, bottom: bottom - rect.top }];
    });
    const move = (element: HTMLElement, point: { x: number; y: number }) => {
      element.style.transform = "translate3d(" + point.x + "px," + point.y + "px,0)";
    };
    if (itemMarkers.current) for (const element of Array.from(itemMarkers.current.children)) {
      const marker = element as HTMLButtonElement;
      const eventPin = marker.dataset.eventPin ? current.eventPins.get(marker.dataset.eventPin) : undefined;
      if (eventPin) {
        const atEdge = usable && (eventPin.effective_priority === "main" || eventPin.id === current.eventPinId ||
          eventPin.id === current.displayedPlace?.event_destination?.pin_id ||
          Boolean(current.displayedPlace && sameVenue(eventPin, current.displayedPlace)));
        const point = screenPoint(renderer, [eventPin.longitude, eventPin.latitude], atEdge ? viewport : mapBounds);
        marker.hidden = !Number.isFinite(point.x) || !Number.isFinite(point.y) || (!atEdge && !point.onScreen);
        marker.dataset.edge = String(atEdge && !point.onScreen);
        if (!marker.hidden) move(marker, point);
        continue;
      }
      const key = marker.dataset.item ?? "";
      const item = current.pins.get(key);
      const place = item ?? current.placePins.get(key);
      if (!place) continue;
      const activePlace = current.displayedPlace;
      const showAtEdge = current.mainPlaces.has(key) || (item?.priority === "main" && item.source.type === "user" && item.can_edit) ||
        (item && item.id === current.selectedItem?.id) || Boolean(place.place_id && place.place_id === activePlace?.place_id);
      const count = (place.connection_bookmarks?.count ?? 0) + (place.realm_bookmarks?.count ?? 0);
      const extraRight = count > 1 ? 14 + String(count - 1).length * 6 : 0;
      const edgeViewport = { ...viewport, right: Math.max(viewport.left, viewport.right - extraRight) };
      const anchor = screenPoint(renderer, pointOf(place), showAtEdge && usable ? viewport : mapBounds);
      const edge = !anchor.onScreen && showAtEdge && usable;
      const point = edge && extraRight ? screenPoint(renderer, pointOf(place), edgeViewport) : anchor;
      marker.hidden = !Number.isFinite(point.x) || !Number.isFinite(point.y) || (!point.onScreen && !edge);
      marker.dataset.edge = String(edge);
      if (!marker.hidden) {
        const obstruction = edge && obstacles.find((box) => point.x + 24 + extraRight > box.left &&
          point.x - 24 < box.right && point.y + 24 > box.top && point.y - 24 < box.bottom);
        move(marker, obstruction ? { ...point, x: obstruction.left > width / 2
          ? obstruction.left - 24 - extraRight : obstruction.right + 24 } : point);
      }
    }
    if (pinMarker.current) {
      pinMarker.current.hidden = !current.markerPlace || !usable;
      if (current.markerPlace && usable) {
        const point = screenPoint(renderer, pointOf(current.markerPlace), viewport);
        pinMarker.current.dataset.edge = String(!point.onScreen);
        move(pinMarker.current, point);
      }
    }
    const point = rendered.current && screenPoint(renderer, rendered.current, viewport);
    const floating = current.threeD && current.appearance.locationMarker3D;
    if (floatingPin.current) {
      floatingPin.current.hidden = !floating || !current.enabled || !usable || !point?.onScreen;
      if (!floatingPin.current.hidden && point) move(floatingPin.current, point);
    }
    if (cards.current) {
      cards.current.hidden = !point?.onScreen || !usable || !current.enabled;
      if (!cards.current.hidden && point) {
        move(cards.current, { x: point.x, y: point.y - (floating ? pinHeadLift : 0) });
      }
    }
    if (selfMarker.current) {
      selfMarker.current.hidden = !point || point.onScreen || !usable || !current.enabled;
      if (!selfMarker.current.hidden && point) move(selfMarker.current, point);
    }
  }

  useLayoutEffect(() => {
    updateOverlays();
  });

  function openPin(latitude: number, longitude: number, point?: { x: number; y: number }) {
    const { lat, lng } = new LngLat(longitude, latitude).wrap();
    if (live.current.trip || !isPoint([lng, lat])) return;
    const pin = { name: "Dropped pin", address: lat.toFixed(5) + ", " + lng.toFixed(5), latitude: lat, longitude: lng, dropped: true };
    if (point) { setSearching(false); setMenu({ kind: "pin", pin, point }); }
    else selectPlaceRef.current(pin);
  }

  useEffect(() => {
    if (!appearance.ready || !canvas.current) return;
    let hold = 0;
    type Tap = { x: number; y: number; time: number };
    let start: Tap | null = null;
    let lastTap: Tap | null = null;
    try {
      const renderer = new LibreMap({
        container: canvas.current, style: live.current.appearance.mapStyle, center: storedPoint,
        zoom: 17, maxPitch: 0, attributionControl: false, renderWorldCopies: false,
      });
      map.current = renderer;
      appliedStyle.current = live.current.appearance.mapStyle;
      renderer.on("style.load", () => {
        const style = live.current.appearance;
        installMapLayers(renderer, style.theme === "dark", style.hasThemeBuildings);
        setStyleRevision((version) => version + 1);
        setMapError("");
      });
      renderer.on("error", () => {
        if (!renderer.getStyle()?.layers?.length) setMapError("Couldn’t load the map.");
      });
      renderer.on("move", updateOverlays);
      renderer.on("resize", updateOverlays);
      renderer.on("movestart", (event) => {
        const state = live.current;
        if (!event.originalEvent) return;
        stopMarkerTransition();
        if (state.focus !== "auto" || !state.enabled || state.inspecting) return;
        cameraGesture.current = true;
        pauseUntil.current = Infinity;
        setPaused(true);
      });
      renderer.on("moveend", () => {
        if (!cameraGesture.current) return;
        cameraGesture.current = false;
        pauseUntil.current = performance.now() + 5000;
      });
      renderer.on("contextmenu", ({ originalEvent, lngLat, point }) => {
        originalEvent.preventDefault();
        if (originalEvent.button === 2) openPin(lngLat.lat, lngLat.lng, point);
      });
      renderer.on("click", () => { setSearching(false); setMenu(null); });
      renderer.on("touchstart", (event) => {
        window.clearTimeout(hold);
        if (event.points.length !== 1) { lastTap = null; start = null; return; }
        const point = { x: event.point.x, y: event.point.y, time: performance.now() };
        start = point;
        if (lastTap && point.time - lastTap.time < 325 && Math.hypot(point.x - lastTap.x, point.y - lastTap.y) < 26) {
          hold = window.setTimeout(() => {
            openPin(event.lngLat.lat, event.lngLat.lng);
            start = null;
          }, 435);
        }
        lastTap = null;
      });
      renderer.on("touchmove", (event) => {
        if (start && (event.points.length !== 1 || Math.hypot(start.x - event.point.x, start.y - event.point.y) > 9)) {
          window.clearTimeout(hold);
          start = null;
        }
      });
      renderer.on("touchend", () => {
        window.clearTimeout(hold);
        if (start && performance.now() - start.time < 220) lastTap = { ...start, time: performance.now() };
        start = null;
      });
      renderer.on("touchcancel", () => { window.clearTimeout(hold); start = null; lastTap = null; });
    } catch { setMapError("This browser couldn’t open the map."); }
    return () => {
      window.clearTimeout(hold);
      cancelAnimationFrame(animation.current);
      stopMarkerTransition();
      focusedMarker.current = undefined;
      map.current?.remove();
      map.current = null;
    };
  // MapLibre listeners use refs for current state and coordinates.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appearance.ready, storedPoint]);

  useEffect(() => {
    if (map.current && appliedStyle.current !== appearance.mapStyle) {
      appliedStyle.current = appearance.mapStyle;
      map.current.setStyle(appearance.mapStyle, { diff: false });
    }
  }, [appearance.mapStyle]);

  useEffect(() => {
    if (map.current && styleRevision && map.current.getStyle()?.layers) {
      showBuildings(map.current, threeD, Boolean(trip) && appearance.buildingTransparency);
      showFlatLocation(map.current, !showFloatingPin);
      updateOverlays();
    }
  // The overlay uses refs for the current map position.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threeD, showFloatingPin, trip, styleRevision, appearance.buildingTransparency]);

  useEffect(() => {
    if (map.current) drawRoutes(map.current, drawnRoutes, trip ? 0 : selected, traveled, mode === "walk" || mode === "hike");
  }, [drawnRoutes, selected, styleRevision, traveled, trip, mode]);

  useEffect(() => {
    const renderer = map.current;
    if (!renderer) return;
    for (const name of ["dragPan", "dragRotate", "scrollZoom", "doubleClickZoom", "touchZoomRotate", "boxZoom", "keyboard"] as const) {
      if (strict) renderer[name].disable();
      else renderer[name].enable();
    }
    if (strict || !threeD) renderer.touchPitch.disable();
    else renderer.touchPitch.enable();
  }, [strict, threeD, styleRevision]);

  function followPadding() {
    const width = root.current?.clientWidth ?? 400;
    const height = root.current?.clientHeight ?? 800;
    const guidance = mobile && !compactLandscape() && trip ? panel.current?.offsetHeight ?? 0 : 0;
    return {
      left: Math.min(showSpeed ? 124 : 20, width * 0.3),
      right: Math.min(profile ? (width < 800 ? 167 : 218) : 20, width * 0.52),
      top: (showSpeed ? 55 : 12) + (showFloatingPin ? 2 * pinHeadLift : 0),
      bottom: Math.min((profile ? 119 : 16) + guidance, height * 0.55),
    };
  }

  useEffect(() => {
    const renderer = map.current;
    if (!renderer || !styleRevision) return;
    if (!location) {
      rendered.current = null;
      drawLocation(renderer, null);
      updateOverlays();
      return;
    }
    const raw = pointOf(location);
    const routeMatch = progress?.fixTimestamp === location.timestamp ? progress?.snapped : undefined;
    const end = trip ? routeMatch ?? raw : driving ? roadPosition(renderer, location) : raw;
    const start = rendered.current ?? end;
    const freshFix = lastCameraFix.current !== location.timestamp;
    lastCameraFix.current = location.timestamp;
    const mayResume = focus === "auto" && !cameraGesture.current &&
      (!pauseUntil.current || (freshFix && performance.now() >= pauseUntil.current));
    if (mayResume && pauseUntil.current) { pauseUntil.current = 0; setPaused(false); }
    const following = !inspecting && (focus === "follow" || mayResume);
    const fromBearing = renderer.getBearing();
    const heading = location.heading != null && Number.isFinite(location.heading) ? location.heading : fromBearing;
    const fromZoom = renderer.getZoom();
    const fromPitch = renderer.getPitch();
    const fromCenter: Point = renderer.getCenter().toArray();
    const zoom = followZoom(location.speed);
    const tilt = threeD ? pitch3D : 0;
    const identical = distance(fromCenter, start) < 12;
    const started = performance.now();
    const ms = duration();
    if (following && !markerTransition.current) renderer.stop();
    function frame(now: number) {
      if (!renderer) return;
      const t = ms ? clamp((now - started) / ms, 0, 1) : 1;
      const amount = 1 - (1 - t) ** 3;
      const point: Point = [
        start[0] + angleDelta(start[0], end[0]) * amount,
        start[1] + (end[1] - start[1]) * amount,
      ];
      rendered.current = point;
      drawLocation(renderer, point);
      if (following && !markerTransition.current && !cameraGesture.current && (focus !== "auto" || pauseUntil.current === 0)) {
        const center: Point = identical ? point : [
          fromCenter[0] + angleDelta(fromCenter[0], point[0]) * amount,
          fromCenter[1] + (point[1] - fromCenter[1]) * amount,
        ];
        renderer.jumpTo({
          center, zoom: fromZoom + (zoom - fromZoom) * amount,
          bearing: fromBearing + angleDelta(fromBearing, heading) * amount,
          pitch: fromPitch + (tilt - fromPitch) * amount, padding: followPadding(),
        });
        if (!threeD && t === 1 && renderer.getMaxPitch()) renderer.setMaxPitch(0);
      } else updateOverlays();
      if (t < 1) animation.current = requestAnimationFrame(frame);
    }
    animation.current = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(animation.current);
  // GPS fixes animate the marker and followed camera together.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location, focus, inspecting, threeD, showFloatingPin, driving, styleRevision, trip, progress?.fixTimestamp, progress?.snapped, profile, showSpeed, mobile]);

  function framing(route: boolean) {
    const width = root.current?.clientWidth ?? 400;
    const height = root.current?.clientHeight ?? 800;
    const sideSheet = !mobile || compactLandscape();
    return {
      left: Math.min(sideSheet && route ? (panel.current?.offsetWidth ?? 0) + 25 : 28, width * 0.53),
      right: Math.min((controls.current?.offsetWidth ?? 40) + 21, width * 0.22),
      top: Math.min((tools.current?.offsetHeight ?? 42) + 24, height * 0.31),
      bottom: Math.min((sideSheet ? 0 : (savePanel.current ?? panel.current)?.offsetHeight ?? 0) + 24, height * 0.44),
    };
  }

  function fit(route: Route) {
    stopMarkerTransition();
    if (map.current) showRouteOverview(map.current, route, threeD ? pitch3D : 0, framing(true), duration());
  }

  function focusPlace(place: Place) {
    const renderer = map.current;
    if (!renderer) return;
    if (trip && focus === "follow") setFocus("free");
    else if (trip && focus === "auto") {
      pauseUntil.current = performance.now() + 5000;
      setPaused(true);
    }
    stopMarkerTransition();
    const center = pointOf(place);
    const previous = focusedMarker.current;
    focusedMarker.current = center;
    const padding = framing(false);
    const pitch = threeD ? pitch3D : 0;
    const ms = duration();
    if (ms && previous && distance(previous, center) > 1 && readMarkerFocusTransition()) {
      const { clientWidth, clientHeight } = renderer.getContainer();
      const inView = screenPoint(renderer, center, { left: 0, top: 0, right: clientWidth, bottom: clientHeight }).onScreen;
      if (!inView && clientWidth > 0 && clientHeight > 0) {
        markerTransition.current = animateMarkerFocus(renderer, center, 16, pitch, padding, () => {
          markerTransition.current = undefined;
        });
        return;
      }
    }
    renderer.easeTo({ center, zoom: 16, pitch, padding, duration: ms });
  }
  function focusDestination() {
    if (displayedPlace) focusPlace(displayedPlace);
  }

  function openEventPin(pin: EventMapPin) {
    setSelectedVenue(null);
    if (!trip) nav.selectPlace(null);
    setItemsOpen(false); setSavingPlace(false); setSearching(false); setMenu(null);
    setLinkedPin(pin);
    setEventPinId(pin.id);
    if (!trip) focusPlace({ longitude: pin.longitude, latitude: pin.latitude, name: pin.events[0]?.title ?? "", address: "" });
  }

  function routeToEvent(pin: EventMapPin) {
    const event = pin.events[0];
    if (!event?.venue || trip) return;
    selectPlace({ ...event.venue.place, latitude: pin.latitude, longitude: pin.longitude, name: event.title,
      address: event.venue.label || event.venue.address,
      event_destination: { pin_id: pin.id, event_id: event.id, occurrence_id: event.occurrence_id } });
    setQuery("");
    setLinkedPin(pin);
    nav.setOptions({ transport, avoid });
    nav.setPreview(true);
  }

  const openEventPinRef = useRef(openEventPin);
  openEventPinRef.current = openEventPin;
  useEffect(() => {
    if (!linkedEventId || !styleRevision) return;
    const controller = new AbortController();
    void calendarApi.detail(linkedEventId, linkedOccurrence, controller.signal).then((event) => {
      if (controller.signal.aborted || !event.venue) return;
      const { place_id, latitude, longitude } = event.venue;
      if (event.status === "ended" || event.status === "canceled") {
        if (!live.current.trip) selectPlaceRef.current(event.venue.place ?? {
          name: event.venue.label || "Dropped pin", address: event.venue.address, latitude, longitude, dropped: true,
        });
        return;
      }
      const pin: EventMapPin = {
        id: place_id ?? `pin:${latitude.toFixed(6)},${longitude.toFixed(6)}`,
        place_id, latitude, longitude, effective_priority: "main", opacity: 1,
        marker_badge: event.status === "live" ? "play" : "clock", host: event.host, events: [event],
      };
      setLinkedPin(pin);
      openEventPinRef.current(pin);
    }).catch(() => {});
    return () => controller.abort();
  }, [linkedEventId, linkedOccurrence, Boolean(styleRevision)]);

  useEffect(() => {
    if (!eventDestination || linkedPin?.id === eventDestination.pin_id) return;
    const controller = new AbortController();
    void calendarApi.detail(eventDestination.event_id, eventDestination.occurrence_id, controller.signal).then((event) => {
      if (!event.venue || controller.signal.aborted) return;
      const { latitude, longitude, place_id } = event.venue;
      setLinkedPin({ id: eventDestination.pin_id, latitude, longitude, place_id, effective_priority: "main", opacity: 1,
        marker_badge: event.status === "live" ? "play" : "clock", host: event.host, events: [event] });
    }).catch(() => {});
    return () => controller.abort();
  }, [eventDestination, linkedPin?.id]);

  useEffect(() => {
    if (!map.current || !styleRevision || trip) return;
    const route = preview ? routes[selected] : undefined;
    if (route && lastFit.current?.route !== route) {
      lastFit.current = { route, place: displayedPlace ?? undefined };
      fit(route);
    } else if (!route && displayedPlace && lastFit.current?.place !== displayedPlace) {
      lastFit.current = { place: displayedPlace };
      focusDestination();
    } else if (!displayedPlace) {
      lastFit.current = undefined;
      if (!eventPinId) {
        stopMarkerTransition();
        focusedMarker.current = undefined;
      }
    }
  // User-selected destinations and routes take precedence over camera tracking.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedPlace, eventPinId, preview, routes, selected, styleRevision, trip]);

  function toggle3D() {
    const renderer = map.current;
    if (!renderer) return;
    stopMarkerTransition();
    const next = !threeD;
    if (next) renderer.setMaxPitch(pitch3D);
    const cameraFollows = location && !inspecting && (focus === "follow" || focus === "auto" && !paused);
    if (!cameraFollows) {
      renderer.stop();
      live.current.threeD = next;
      if (!next && duration()) renderer.once("moveend", () => {
        if (!live.current.threeD) renderer.setMaxPitch(0);
      });
      renderer.easeTo({ pitch: next ? pitch3D : 0, duration: duration() });
      if (!next && !duration()) renderer.setMaxPitch(0);
    }
    setThreeD(next);
  }

  function resetFocus() {
    stopMarkerTransition();
    pauseUntil.current = 0;
    cameraGesture.current = false;
    setPaused(false);
  }

  useEffect(() => {
    if (!searchOpen) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchPlaces(query.trim(), controller.signal).then((results) => {
        if (!controller.signal.aborted) setPlaces(results);
      }).catch((error: unknown) => {
        if (!controller.signal.aborted) setSearchError(mapRequestError(error, "Couldn’t search for places."));
      });
    }, 350);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [searchOpen, query, attempt]);

  useEffect(() => {
    if (!searchOpen && !menu) return;
    function outside(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node) || popup.current?.contains(target) || menu?.anchor?.contains(target)) return;
      if (searchOpen && search.current?.parentElement?.contains(target)) return;
      setSearching(false);
      setMenu(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") { setSearching(false); setMenu(null); }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [menu, searchOpen]);

  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => {
      if (root.current) {
        const visiblePanel = (mobile ? savePanel.current : null) ?? panel.current;
        const reserved = visiblePanel?.offsetHeight ?? 0;
        root.current.style.setProperty("--mf-panel", reserved + "px");
      }
      updateOverlays();
      resized((value) => value + 1);
    });
    if (root.current) observer.observe(root.current);
    if (panel.current) observer.observe(panel.current);
    if (savePanel.current) observer.observe(savePanel.current);
    const viewport = window.visualViewport;
    const reposition = () => resized((value) => value + 1);
    viewport?.addEventListener("resize", reposition);
    return () => {
      observer.disconnect();
      viewport?.removeEventListener("resize", reposition);
    };
  // Observe the sheet only while it is part of the displayed layout.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchOpen, Boolean(displayedPlace), Boolean(trip), Boolean(selectedEventPin), mobile, itemsOpen, savingPlace]);

  useLayoutEffect(() => {
    if (!popup.current || !root.current) return;
    const pop = popup.current;
    const bounds = root.current.getBoundingClientRect();
    const gap = 12;
    if (searchOpen && tools.current) {
      const rect = tools.current.getBoundingClientRect();
      const beside = !mobile && bounds.right - rect.right >= 260;
      const top = beside ? rect.top : rect.bottom + 8;
      const visibleBottom = window.visualViewport
        ? window.visualViewport.height + window.visualViewport.offsetTop : bounds.bottom;
      const width = beside ? bounds.right - rect.right - 80 : bounds.width - gap * 2;
      pop.style.width = Math.min(350, width) + "px";
      pop.style.left = (beside ? rect.right - bounds.left + gap : rect.left - bounds.left) + "px";
      pop.style.top = top - bounds.top + "px";
      pop.style.maxHeight = Math.max(0, Math.min(390, visibleBottom - top - gap)) + "px";
      return;
    }
    pop.style.width = "";
    pop.style.maxHeight = "";
    if (!menu) return;
    const rect = menu.anchor?.getBoundingClientRect();
    let left = menu.point?.x ?? (rect ? (menu.kind === "mode" || menu.kind === "info" ? rect.left : rect.right - pop.offsetWidth) - bounds.left : gap);
    let top = menu.point?.y ?? (rect ? (menu.kind === "options" || menu.kind === "info" ? rect.top - pop.offsetHeight - 6 : rect.bottom + 6) - bounds.top : gap);
    if (menu.kind === "options" && rect && top < gap && panel.current) {
      const panelEdge = panel.current.getBoundingClientRect().right - bounds.left;
      if (panelEdge + pop.offsetWidth + gap * 2 < bounds.width) {
        left = panelEdge + gap;
        top = rect.top - bounds.top;
      }
    }
    pop.style.left = clamp(left, gap, Math.max(gap, bounds.width - pop.offsetWidth - gap)) + "px";
    pop.style.top = clamp(top, gap, Math.max(gap, bounds.height - pop.offsetHeight - gap)) + "px";
  });

  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let active = true;
    let pending = false;
    let lock: WakeLockSentinel | undefined;
    async function acquire() {
      if (document.hidden || pending || (lock && !lock.released)) return;
      pending = true;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (active) lock = next;
        else await next.release();
      } catch { /* The browser can decline to keep the display awake. */ }
      finally { pending = false; }
    }
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  function openMenu(kind: Menu["kind"], anchor: HTMLElement) {
    setSearching(false);
    setMenu((previous) => previous?.kind === kind ? null : { kind, anchor });
  }
  const locationStatus = locationError || (enabled && !location ? "Finding your location…" : "");
  const displayStatus = mapError || (viewportItems.unavailable ? "This map is unavailable." : "") || nav.notice || locationStatus;
  const availableAvoid: Avoid[] = mode === "drive" ? ["tolls", "ferries", "highways"] : ["ferries"];
  const routePanelVisible = !selectedEventPin && (!searchOpen || !mobile) && (!itemsOpen || Boolean(trip)) && !(savingPlace && mobile);
  const listVisible = itemsOpen && !trip && !savingPlace && (!searchOpen || !mobile);
  const showSave = savingPlace && displayedPlace && !trip && (!searchOpen || !mobile);

  return <div className="mf-root cl-redesign" data-theme={appearance.theme} data-mobile={mobile}
    data-sheet={Boolean(selectedEventPin || (displayedPlace && routePanelVisible) || listVisible || showSave)} ref={root} aria-label="Map Feed">
    <div className="mf-canvas" ref={canvas} />
    <div className="mf-item-markers" ref={itemMarkers}>
      {Array.from(pins.values()).map((item) => coveredByEvent(item) && !(explicitVenue && item.id === selectedItem?.id) ? null : <ItemPin key={item.id} item={item}
        selected={item.id === selectedItem?.id || Boolean(focusedPlace?.place_id && focusedPlace.place_id === item.place_id)} onClick={() => {
          if (selectedItem?.id === item.id || trip) focusPlace(item);
          else selectItem(item);
        }} />)}
      {Array.from(placePins, ([key, place]) => coveredByEvent(place) && !(explicitVenue && place.place_id === focusedPlaceId) ? null : <PlacePin key={key} place={place}
        selected={focusedPlace?.place_id === place.place_id} onClick={() => {
          if (focusedPlace?.place_id === place.place_id || trip) focusPlace(place);
          else selectPlace(place);
        }} />)}
      {Array.from(eventPins.values(), (pin) => <EventPin key={`event:${pin.id}`} pin={pin} selected={pin.id === eventPinId || pin.id === eventDestination?.pin_id}
          onClick={() => openEventPin(pin)} />)}
    </div>
    <MapLocationOverlays auth={auth} place={markerPlace} navigating={Boolean(trip)} located={Boolean(location)}
      showProfile={profile} showSpeed={showSpeed} speed={location?.speed ?? null}
      pinRef={pinMarker} selfRef={selfMarker} floatingPinRef={floatingPin} cardsRef={cards} onPlace={focusDestination}
      onSelf={() => {
        if (!map.current || !rendered.current) return;
        resetFocus();
        map.current.easeTo({ center: rendered.current, zoom: followZoom(location?.speed ?? null),
          pitch: threeD ? pitch3D : 0, padding: followPadding(), duration: duration() });
      }} />
    <div className="mf-tools" ref={tools}>
      {trip ? <Instruction nav={nav} /> : <>
        <button className="mf-mode mf-surface" type="button" title="Map mode" aria-label={"Map mode: " + (driving ? "Driving" : "Casual")}
          aria-expanded={menu?.kind === "mode"} onClick={(event) => openMenu("mode", event.currentTarget)}>
          <Icon n={driving ? "directions_car" : "explore"} /><span>{driving ? "Driving" : "Casual"}</span>
        </button>
        <label className="mf-search mf-surface"><Icon n="search" s={17} />
          <input ref={search} type="search" value={query} maxLength={250} autoComplete="off"
            aria-label="Search for a place" aria-controls="mf-places" aria-expanded={searchOpen}
            placeholder="Search for a place" onFocus={() => { setSearching(true); setMenu(null); }}
            onChange={(event) => {
              setQuery(event.target.value); setSearching(true); setMenu(null); setPlaces(null); setSearchError("");
            }} />
        </label>
        <button className="mf-transport mf-surface" type="button" title={driving ? "Vehicle" : "You are on a"}
          aria-label={(driving ? "Vehicle: " : "You are on a: ") + transports[mode].label}
          aria-expanded={menu?.kind === "transport"} onClick={(event) => openMenu("transport", event.currentTarget)}>
          <Icon n={transports[mode].icon} /><span className="mf-transport-label">{transports[mode].label}</span>
          <Icon n="keyboard_arrow_down" s={14} />
        </button>
      </>}
    </div>
    <div className="mf-controls" ref={controls} aria-label="Map controls">
      <MapControl label={threeD ? "Switch to 2D" : "Switch to 3D"} active={threeD} onClick={toggle3D}>{threeD ? "3D" : "2D"}</MapControl>
      <MapControl icon={enabled ? "location_on" : "location_off"} label={enabled ? "Disable location" : "Enable location"}
        active={enabled && !locationError} onClick={() => { resetFocus(); save({ enable_location: !enabled }); }} />
      <MapControl icon={focusIcons[focus]} label={focusLabels[focus]} active={enabled && focus !== "free" && !paused}
        onClick={() => { resetFocus(); setFocus(focusNext[focus]); }} />
      <MapControl icon="account_circle" label={profile ? "Hide profile" : "Show profile"} active={profile}
        onClick={() => { setProfile(!profile); writeMapCache("chatterloop:map-profile", !profile); }} />
      {driving && <MapControl icon="speed" label={speed ? "Hide speed" : "Show speed"} active={speed}
        onClick={() => { setSpeed(!speed); save({ toggleSpeed: !speed }); }} />}
      {!trip && <MapControl icon="bookmarks" label="Map Items" active={itemsOpen} onClick={() => {
        setEventPinId(null); setItemsOpen(!itemsOpen); setSavingPlace(false); setSearching(false); setMenu(null);
      }} />}
    </div>
    {displayStatus && <div className="mf-status mf-surface" role="status">{displayStatus}</div>}
    {selectedEventPin && <EventPlacePanel pin={selectedEventPin} panelRef={panel} onClose={() => setEventPinId(null)}
      onDirections={!trip && selectedEventPin.events[0]?.venue ? () => routeToEvent(selectedEventPin) : undefined}
      onPlace={selectedEventPin.events[0]?.venue?.place && !trip ? () => selectPlace(selectedEventPin.events[0].venue!.place!) : undefined} />}
    {routePanelVisible && <RoutePanel nav={nav} panelRef={panel} mode={mode} driving={driving}
      avoid={trip?.avoid ?? avoid} locationEnabled={enabled} hasLocation={Boolean(location)} locationError={locationError}
      optionsOpen={menu?.kind === "options"} onOptions={(event) => openMenu("options", event.currentTarget)}
      onClose={() => { setMenu(null); setSavingPlace(false); setSelectedVenue(null); nav.selectPlace(null); setQuery(""); }}
      itemDetails={selectedItem && <ItemDetails item={selectedItem} hideSource={Boolean(sharedDetails)} />}
      bookmarkHeading={bookmarkHeading}
      placeMetadata={resolvedPlace && <PlaceMetadata place={resolvedPlace} includeAddress={Boolean(bookmarkHeading)} />}
      placeDetails={sharedDetails && <PlaceBookmarkDetails key={sharedDetails.place_id} place={sharedDetails} handle={scopeHandle} />}
      itemIcon={resolvedPlace ? <span className="mf-place-detail-icon">
        <PlaceGlyph type={resolvedPlace.type} icon={resolvedPlace.personal_bookmark_icon ?? resolvedPlace.realm_bookmark_icon} />
        {resolvedPlace.is_saved_by_viewer && <PlaceBookmarkBadge />}
      </span> :
        selectedItem ? <PinArt icon={selectedItem.icon} /> :
          displayedPlace?.type && displayedPlace.type !== "unknown" ? <PlaceGlyph type={displayedPlace.type} size={19} /> :
          <Icon n={displayedPlace?.dropped ? "push_pin" : "flag"} s={19} />}
      hideDestinationActions={savingPlace}
      onSavePlace={!eventDestination && (!selectedItem || selectedItem.can_edit) ? () => {
        if (!selectedItem && editableBookmark) selectItem(editableBookmark);
        setMenu(null); setSavingPlace(true);
      } : undefined}
      savePlaceLabel={editableBookmark ? (editableBookmark.place_id ? "Edit bookmark" : "Edit place") : displayedPlace?.dropped ? "Save place" : "Bookmark"}
      onEnableLocation={() => save({ enable_location: true })}
      onTransport={selectTransport} onOverview={(index) => selected === index ? fit(routes[index]) : nav.setSelected(index)}
      onDirections={() => { nav.setOptions({ transport, avoid }); nav.setPreview(true); }}
      onStart={() => { resetFocus(); nav.start(); }} onEnd={() => { nav.finish(); setQuery(""); }} />}
    {listVisible && <MapItemsPanel handle={scopeHandle} source={viewportItems.source} panelRef={panel}
      revision={itemRevision} selected={selectedItem?.id} onSelect={(item) => selectItem(item, true)} onClose={() => setItemsOpen(false)}
      onAddPin={() => {
        if (!map.current) return;
        const { lat, lng } = map.current.getCenter();
        openPin(lat, lng);
        setSavingPlace(true);
      }} />}
    {scopeHandle && !displayedPlace && !listVisible && !searchOpen &&
      <section className="mf-details mf-surface mf-scope-summary">
        <header>{viewportItems.source ? <SourceAvatar source={viewportItems.source} size={36} /> :
          <span className="mf-choice-icon"><Icon n="map" s={20} /></span>}
          <div><h2>{viewportItems.source ? <SourceName source={viewportItems.source} /> : scopeHandle}</h2><small>Map · @{scopeHandle}</small></div>
          <Link className="mf-mini" to="/mapfeed" aria-label="Back to Map Feed" title="Back to Map Feed"><Icon n="arrow_back" s={18} /></Link>
        </header>
      </section>}
    {showSave && <SavePlacePanel key={selectedItem?.id ?? `${displayedPlace.latitude},${displayedPlace.longitude}`}
      place={displayedPlace} existing={selectedItem} handle={scopeHandle} panelRef={savePanel}
      onClose={() => setSavingPlace(false)}
      onSaved={(item) => applySavedItem(item, displayedPlace)}
      onDeleted={removeSavedItem} />}

    <div className="mf-info"><MapControl icon="info_outline" label="Map information"
      onClick={(event) => openMenu("info", event.currentTarget)} /></div>
    {(searchOpen || menu) && <div className="mf-popover mf-surface" ref={popup}
      id={searchOpen ? "mf-places" : undefined} data-kind={searchOpen ? "search" : menu?.kind}>
      {searchOpen ? searchError ? <>
        <p role="alert">{searchError}</p><Btn type="button" variant="outline" onClick={() => {
          setSearchError(""); setAttempt((value) => value + 1);
        }}>Try again</Btn>
      </> : places === null ? <>
        <h3 role="status">Searching places…</h3>
        <div aria-hidden="true">{[0, 1, 2].map((row) => <div className="mf-place-skeleton" key={row}>
          <i /><span><i /><i /></span>
        </div>)}</div>
      </> : places.length ? placeSearchGroups(places).map(({ label, results }) => <section key={label}>
        <h3>{label}</h3>
        {results.map((place, index) => <Choice key={place.place_id ?? index} icon="location_on"
          leading={<PlaceSearchIcon place={place} />} label={place.name} detail={place.address}
          onClick={() => selectPlace(place, true)} />)}
      </section>) : <p>No matching places.</p> : menu?.kind === "mode" ? <>
        <h3>Map mode</h3>
        <Choice icon="explore" label="Casual" detail="Explore the map around you." selected={!driving}
          onClick={() => { if (driving) selectTransport("walk"); setMenu(null); }} />
        <Choice icon="directions_car" label="Driving" detail="Get extra tools for the road." selected={driving}
          onClick={() => { if (!driving) selectTransport("drive"); setMenu(null); }} />
      </> : menu?.kind === "transport" ? <>
        <h3>{driving ? "Vehicle" : "You are on a"}</h3>
        {(driving ? drivingTransports : casualTransports).map((item) => <Choice key={item} icon={transports[item].icon}
          label={transports[item].label} selected={mode === item} onClick={() => { selectTransport(item); setMenu(null); }} />)}
      </> : menu?.kind === "options" ? <>
        <h3>Route options</h3>
        {availableAvoid.map((item) => <Choice key={item} label={avoidLabels[item]} selected={avoid.includes(item)}
          onClick={() => {
            const next = avoid.includes(item) ? avoid.filter((value) => value !== item) : [...avoid, item];
            setAvoid(next); nav.setOptions({ transport, avoid: next });
          }} />)}
      </> : menu?.kind === "pin" && menu.pin ? <Choice icon="push_pin" label="Drop pin" onClick={() => {
        if (menu.pin) selectPlace(menu.pin);
      }} /> : menu?.kind === "info" && <>
        <h3>Map information</h3>
        <p><a href="https://www.maptiler.com/copyright/" target="_blank" rel="noreferrer">© MapTiler</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a></p>
        <p>Search and directions by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a></p>
        <p>Map renderer by <a href="https://maplibre.org/" target="_blank" rel="noreferrer">MapLibre</a></p>
        <p><a href="https://game-icons.net/1x1/delapouite/palm-tree.html" target="_blank" rel="noreferrer">Palm tree by Delapouite</a> · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">CC BY 3.0</a></p>
        <p><a href="https://fontawesome.com/icons/map-location-dot" target="_blank" rel="noreferrer">Map Location Dot by Font Awesome</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></p>
      </>}
    </div>}
  </div>;
}
