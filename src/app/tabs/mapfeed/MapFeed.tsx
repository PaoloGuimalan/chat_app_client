import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LngLat, Map as LibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useDispatch, useSelector } from "react-redux";
import { Btn, Icon, useTheme } from "@/reusables/design";
import { persistSettings } from "@/reusables/hooks/localforagehelper";
import type { AuthenticationInterface, ICoordinatesAnchor, IUserSettings } from "@/reusables/vars/interfaces";
import { SET_USER_SETTINGS } from "@/redux/types";
import {
  angleDelta, avoidLabels, casualTransports, clamp, distance, drivingTransports, followZoom,
  isPoint, mapRequestError, pointOf, readMapCache, searchPlaces, transports, writeMapCache,
  type Avoid, type Focus, type Place, type Point, type Route, type Transport,
} from "./mapNavigation";
import { drawLocation, drawRoutes, installMapLayers, pitch3D, roadPosition, screenPoint, showBuildings, showRouteOverview } from "./mapRenderer";
import { useMapDirections } from "./useMapDirections";
import { useMapFeedAppearance } from "./useMapFeedAppearance";
import { Choice, MapControl, MapLocationOverlays, RoutePanel, Instruction } from "./MapFeedWidgets";
import "./mapFeed.css";

const initialPoint: Point = [120.9842, 14.5995];
const focusLabels = { free: "Free Roam", follow: "Follow", auto: "Auto Focus" };
const focusIcons = { free: "location_searching", follow: "my_location", auto: "center_focus_strong" };
const focusNext: Record<Focus, Focus> = { auto: "free", free: "follow", follow: "auto" };
const duration = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 450;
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
interface Props { locationError: string; mobileNavigation?: ReactNode }

export default function MapFeed(props: Props) {
  const auth = useSelector((state: StateShape) => state.authentication);
  return <MapFeedContent key={auth.user.entity_id} auth={auth} {...props} />;
}

function MapFeedContent({ auth, locationError, mobileNavigation }: Props & { auth: AuthenticationInterface }) {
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
  const [focus, setFocus] = useState<Focus>("auto");
  const [paused, setPaused] = useState(false);
  const [profile, setProfile] = useState(() => readMapCache<boolean>("chatterloop:map-profile") ?? true);
  const [speed, setSpeed] = useState(settings.map_feed_access.toggleSpeed);
  const [tabsOpen, setTabsOpen] = useState(true);
  const [transport, setTransport] = useState<Transport>(trip?.transport ?? (settings.map_feed_access.current_mode === 2 ? "drive" : "walk"));
  const [avoid, setAvoid] = useState<Avoid[]>(trip?.avoid ?? []);
  const mode = trip?.transport ?? transport;
  const driving = drivingTransports.includes(mode);
  const showSpeed = driving && speed;
  const inspecting = Boolean(displayedPlace && !trip);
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
  const [, resized] = useState(0);

  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const pinMarker = useRef<HTMLButtonElement>(null);
  const selfMarker = useRef<HTMLButtonElement>(null);
  const cards = useRef<HTMLDivElement>(null);
  const map = useRef<LibreMap | null>(null);
  const rendered = useRef<Point | null>(null);
  const animation = useRef(0);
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
  const live = useRef({ focus, inspecting, enabled, threeD, displayedPlace, profile, showSpeed, trip, appearance, tabsOpen });
  live.current = { focus, inspecting, enabled, threeD, displayedPlace, profile, showSpeed, trip, appearance, tabsOpen };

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
    save({ current_mode: drivingTransports.includes(next) ? 2 : 0 });
  }

  function selectPlace(place: Place) {
    setSearching(false);
    setMenu(null);
    setQuery(place.dropped ? "" : place.name);
    nav.selectPlace(place);
  }
  const selectPlaceRef = useRef(selectPlace);
  selectPlaceRef.current = selectPlace;

  function updateOverlays() {
    const renderer = map.current;
    if (!renderer || !root.current) return;
    const current = live.current;
    const { clientWidth: width, clientHeight: height } = root.current;
    const dock = current.tabsOpen ? tabs.current?.offsetHeight ?? 0 : 0;
    const sheet = tabs.current && height >= 520 ? panel.current?.offsetHeight ?? 0 : 0;
    const viewport = { left: 25, right: width - 26, top: Math.min(height * 0.31, (tools.current?.offsetHeight ?? 0) + 35), bottom: height - sheet - dock - 24 };
    const usable = viewport.bottom > viewport.top;
    const move = (element: HTMLElement, point: { x: number; y: number }) => {
      element.style.transform = "translate3d(" + point.x + "px," + point.y + "px,0)";
    };
    if (pinMarker.current) {
      pinMarker.current.hidden = !current.displayedPlace || !usable;
      if (current.displayedPlace && usable) {
        const point = screenPoint(renderer, pointOf(current.displayedPlace), viewport);
        pinMarker.current.dataset.edge = String(!point.onScreen);
        move(pinMarker.current, point);
      }
    }
    const point = rendered.current && screenPoint(renderer, rendered.current, viewport);
    if (cards.current) {
      cards.current.hidden = !point?.onScreen || !usable || !current.enabled;
      if (!cards.current.hidden && point) move(cards.current, point);
    }
    if (selfMarker.current) {
      selfMarker.current.hidden = !point || point.onScreen || !usable || !current.enabled;
      if (!selfMarker.current.hidden && point) move(selfMarker.current, point);
    }
  }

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
        zoom: 16, maxPitch: 0, attributionControl: false, renderWorldCopies: false,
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
        if (!event.originalEvent || state.focus !== "auto" || !state.enabled || state.inspecting) return;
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
    }
  }, [threeD, trip, styleRevision, appearance.buildingTransparency]);

  useEffect(() => {
    if (map.current) drawRoutes(map.current, drawnRoutes, trip ? 0 : selected, traveled);
  }, [drawnRoutes, selected, styleRevision, traveled, trip]);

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
    const dock = tabsOpen ? tabs.current?.offsetHeight ?? 0 : 0;
    const guidance = tabs.current && height >= 520 && trip ? panel.current?.offsetHeight ?? 0 : 0;
    return {
      left: Math.min(showSpeed ? 124 : 20, width * 0.3),
      right: Math.min(profile ? (width < 800 ? 167 : 218) : 20, width * 0.52),
      top: showSpeed ? 55 : 12,
      bottom: Math.min((profile ? 119 : 16) + dock + guidance, height * 0.55),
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
    const end = trip ? progress?.snapped ?? raw : driving ? roadPosition(renderer, raw, location.accuracy ?? 0) : raw;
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
    if (following) renderer.stop();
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
      if (following && !cameraGesture.current && (focus !== "auto" || pauseUntil.current === 0)) {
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
  }, [location, focus, inspecting, threeD, driving, styleRevision, trip, progress?.snapped, profile, showSpeed, tabsOpen]);

  function framing(route: boolean) {
    const width = root.current?.clientWidth ?? 400;
    const height = root.current?.clientHeight ?? 800;
    const dock = tabsOpen ? tabs.current?.offsetHeight ?? 0 : 0;
    const sideSheet = !mobileNavigation || height < 520;
    return {
      left: Math.min(sideSheet && route ? (panel.current?.offsetWidth ?? 0) + 25 : 28, width * 0.53),
      right: Math.min((controls.current?.offsetWidth ?? 40) + 21, width * 0.22),
      top: Math.min((tools.current?.offsetHeight ?? 42) + 24, height * 0.31),
      bottom: Math.min(dock + (sideSheet ? 0 : panel.current?.offsetHeight ?? 0) + 24, height * 0.44),
    };
  }

  function fit(route: Route) {
    if (map.current) showRouteOverview(map.current, route, threeD ? pitch3D : 0, framing(true), duration());
  }

  function focusDestination() {
    if (!displayedPlace || !map.current) return;
    if (trip && focus === "follow") setFocus("free");
    else if (trip && focus === "auto") {
      pauseUntil.current = performance.now() + 5000;
      setPaused(true);
    }
    map.current.easeTo({ center: pointOf(displayedPlace), zoom: 16, pitch: threeD ? pitch3D : 0, padding: framing(false), duration: duration() });
  }

  useEffect(() => {
    if (!map.current || !styleRevision || trip) return;
    const route = preview ? routes[selected] : undefined;
    if (route && lastFit.current?.route !== route) {
      lastFit.current = { route, place: displayedPlace ?? undefined };
      fit(route);
    } else if (!route && displayedPlace && lastFit.current?.place !== displayedPlace) {
      lastFit.current = { place: displayedPlace };
      focusDestination();
    } else if (!displayedPlace) lastFit.current = undefined;
  // User-selected destinations and routes take precedence over camera tracking.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedPlace, preview, routes, selected, styleRevision, trip]);

  function toggle3D() {
    const renderer = map.current;
    if (!renderer) return;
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
        root.current.style.setProperty("--mf-panel", (panel.current?.offsetHeight ?? 0) + "px");
        root.current.style.setProperty("--mf-tabs", (tabsOpen ? tabs.current?.offsetHeight ?? 0 : 0) + "px");
      }
      updateOverlays();
      resized((value) => value + 1);
    });
    if (root.current) observer.observe(root.current);
    if (panel.current) observer.observe(panel.current);
    if (tabs.current) observer.observe(tabs.current);
    const viewport = window.visualViewport;
    const reposition = () => resized((value) => value + 1);
    viewport?.addEventListener("resize", reposition);
    return () => {
      observer.disconnect();
      viewport?.removeEventListener("resize", reposition);
    };
  // Observe the sheet only while it is part of the displayed layout.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchOpen, Boolean(displayedPlace), Boolean(trip), mobileNavigation, tabsOpen]);

  useLayoutEffect(() => {
    if (!popup.current || !root.current) return;
    const pop = popup.current;
    const bounds = root.current.getBoundingClientRect();
    const gap = 12;
    if (searchOpen && tools.current) {
      const rect = tools.current.getBoundingClientRect();
      const beside = !mobileNavigation && bounds.right - rect.right >= 260;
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
  const displayStatus = mapError || nav.notice || locationStatus;
  const availableAvoid: Avoid[] = mode === "drive" ? ["tolls", "ferries", "highways"] : ["ferries"];

  return <div className="mf-root cl-redesign" data-theme={appearance.theme} data-mobile={Boolean(mobileNavigation)}
    data-sheet={Boolean(displayedPlace && (!searchOpen || !mobileNavigation))}
    data-tabs={tabsOpen ? "visible" : "hidden"} ref={root} aria-label="Map Feed">
    <div className="mf-canvas" ref={canvas} />
    <MapLocationOverlays auth={auth} place={displayedPlace} navigating={Boolean(trip)} located={Boolean(location)}
      showProfile={profile} showSpeed={showSpeed} speed={location?.speed ?? null}
      pinRef={pinMarker} selfRef={selfMarker} cardsRef={cards} onPlace={focusDestination}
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
    </div>
    {displayStatus && <div className="mf-status mf-surface" role="status">{displayStatus}</div>}
    {(!searchOpen || !mobileNavigation) && <RoutePanel nav={nav} panelRef={panel} mode={mode} driving={driving}
      avoid={trip?.avoid ?? avoid} locationEnabled={enabled} hasLocation={Boolean(location)} locationError={locationError}
      optionsOpen={menu?.kind === "options"} onOptions={(event) => openMenu("options", event.currentTarget)}
      onClose={() => { setMenu(null); nav.selectPlace(null); setQuery(""); }} onEnableLocation={() => save({ enable_location: true })}
      onTransport={selectTransport} onOverview={(index) => selected === index ? fit(routes[index]) : nav.setSelected(index)}
      onDirections={() => { nav.setOptions({ transport, avoid }); nav.setPreview(true); }}
      onStart={() => { resetFocus(); nav.start(); }} onEnd={() => { nav.finish(); setQuery(""); }} />}

    <div className="mf-info"><MapControl icon="info_outline" label="Map information"
      onClick={(event) => openMenu("info", event.currentTarget)} /></div>
    {mobileNavigation && <>
      <button type="button" className="mf-tab-handle mf-surface" aria-controls="mf-navigation" aria-expanded={tabsOpen}
        aria-label={tabsOpen ? "Hide tabs" : "Show tabs"} onClick={() => setTabsOpen((value) => !value)}>
        <Icon n={tabsOpen ? "keyboard_arrow_down" : "keyboard_arrow_up"} s={20} />
      </button>
      <div id="mf-navigation" ref={tabs} className="mf-navigation cl-redesign" aria-hidden={!tabsOpen} data-theme={theme}>{mobileNavigation}</div>
    </>}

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
      </> : <>
        <h3>Places</h3>
        {places.length ? places.map((place, index) => <Choice key={index} icon="location_on" label={place.name} detail={place.address}
          onClick={() => selectPlace(place)} />) : <p>No matching places.</p>}
      </> : menu?.kind === "mode" ? <>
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
      </>}
    </div>}
  </div>;
}
