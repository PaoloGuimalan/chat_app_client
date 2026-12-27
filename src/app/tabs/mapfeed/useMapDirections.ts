import { useEffect, useMemo, useRef, useState } from "react";
import type { ICoordinatesAnchor } from "@/reusables/vars/interfaces";
import {
  distance, isPoint, mapRequestError, matchRoute, measureRoute, pointOf, readNavigationAudio,
  readTrip, requestRoutes, saveRouteDestination, writeMapCache,
  type Avoid, type Place, type Point, type Route, type Transport, type Trip,
} from "./mapNavigation";

interface TripProgress {
  traveled: number;
  index: number;
  point: Point;
  snapped?: Point;
  fixTimestamp?: number;
}

export function useMapDirections(account: string, location: ICoordinatesAnchor | null) {
  const tripKey = `chatterloop:map-active-trip:${account}`;
  const [trip, setTrip] = useState(() => readTrip(tripKey));
  const activeTrip = useRef(trip);
  const [place, setPlace] = useState<Place | null>(null);
  const [preview, setPreview] = useState(false);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [selected, setSelected] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [options, setOptions] = useState<{ transport: Transport; avoid: Avoid[] }>({ transport: "walk", avoid: [] });
  const [progress, setProgress] = useState<TripProgress | null>(null);
  const [requestNumber, setRequestNumber] = useState(0);
  const locationRef = useRef(location);
  locationRef.current = location;
  const lastProgress = useRef(0);
  const drift = useRef({ since: 0, count: 0, lastFix: 0, retryAt: 0 });
  const reroute = useRef<AbortController | null>(null);
  const cue = useRef(-1);
  const audio = useRef<AudioContext | null>(null);
  const activeRoute = trip?.route;
  const path = useMemo(() => activeRoute && measureRoute(activeRoute), [activeRoute]);
  const ready = Boolean(location);
  const latitude = place?.latitude;
  const longitude = place?.longitude;

  useEffect(() => {
    if (!preview || latitude === undefined || longitude === undefined || !ready || trip) return;
    const controller = new AbortController();
    setPending(true);
    setError("");
    setRoutes([]);
    setSelected(0);
    const timer = window.setTimeout(() => {
      const current = locationRef.current;
      if (!current) return;
      requestRoutes(pointOf(current), { latitude, longitude }, options.transport, options.avoid, "preview", controller.signal)
        .then((response) => {
          if (!controller.signal.aborted) setRoutes(response);
        }).catch((reason: unknown) => {
          if (!controller.signal.aborted) setError(mapRequestError(reason, "Couldn’t load directions."));
        }).finally(() => {
          if (!controller.signal.aborted) setPending(false);
        });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [latitude, longitude, preview, ready, options, trip, requestNumber]);

  useEffect(() => {
    lastProgress.current = 0;
    drift.current.since = 0;
    drift.current.count = 0;
    drift.current.lastFix = 0;
    cue.current = -1;
    setProgress(null);
    return () => { reroute.current?.abort(); reroute.current = null; };
  }, [activeRoute]);

  useEffect(() => () => {
    if (cue.current >= 0) window.speechSynthesis?.cancel();
    if (audio.current) void audio.current.close().catch(() => undefined);
  }, []);

  function commitTrip(next: Trip | null) {
    activeTrip.current = next;
    writeMapCache(tripKey, next && {
      ...next, place: { ...next.place, connection_bookmarks: undefined },
    });
    setTrip(next);
  }

  const routeDestination = trip?.place;
  useEffect(() => {
    if (!routeDestination?.place_token || routeDestination.place_id || routeDestination.dropped) return;
    let relevant = true;
    void saveRouteDestination(routeDestination.place_token).then((saved) => {
      const current = activeTrip.current;
      if (!relevant || current?.place !== routeDestination || !saved.place_id) return;
      commitTrip({ ...current, place: { ...routeDestination, place_id: saved.place_id,
        type: saved.type ?? routeDestination.type, is_verified: saved.is_verified, place_token: undefined } });
    }).catch(() => { /* Saving a Place does not interrupt the active route. */ });
    return () => { relevant = false; };
  // Register once per selected destination, including a restored active trip.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeDestination, tripKey]);

  function finish(message = "") {
    reroute.current?.abort();
    reroute.current = null;
    if (cue.current >= 0) window.speechSynthesis?.cancel();
    commitTrip(null);
    setPlace(null);
    setPreview(false);
    setRoutes([]);
    setNotice(message);
  }

  function playNavigationCue(instruction: string) {
    const mode = readNavigationAudio();
    if (mode === "Voice" && window.speechSynthesis && window.SpeechSynthesisUtterance) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(instruction));
    } else if (mode === "Tone" && window.AudioContext) {
      try {
        const context = audio.current ??= new AudioContext();
        void context.resume().then(() => {
          const note = context.createOscillator();
          const gain = context.createGain();
          note.frequency.value = 660;
          gain.gain.setValueAtTime(0.16, context.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.22);
          note.connect(gain).connect(context.destination);
          note.start();
          note.stop(context.currentTime + 0.24);
        }).catch(() => undefined);
      } catch { /* The browser can require a fresh user gesture for audio. */ }
    }
  }

  useEffect(() => {
    if (!trip || !path) return;
    const state = drift.current;
    const resetOffRoute = () => { state.count = 0; state.since = 0; };
    if (!location || document.hidden) {
      resetOffRoute();
      return;
    }
    const now = Date.now();
    const when = location.timestamp ?? now;
    const { accuracy } = location;
    if (when <= state.lastFix) return;
    const elapsed = state.lastFix ? (when - state.lastFix) / 1000 : Infinity;
    state.lastFix = when;
    if (elapsed > 8) resetOffRoute();
    if (now - when > 20000 || accuracy == null || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 65) {
      resetOffRoute();
      return;
    }
    const point = pointOf(location);
    const match = matchRoute(path, point);
    const tolerance = Math.max(45, accuracy + 22);
    if (match.meters <= tolerance) {
      resetOffRoute();
      if (reroute.current) {
        reroute.current.abort();
        reroute.current = null;
        setNotice("");
      }
      const speed = location.speed != null && Number.isFinite(location.speed) ? Math.max(25, location.speed) : 25;
      const reachable = lastProgress.current + Math.max(90, speed * elapsed + tolerance);
      const local = match.traveled <= reachable ? match : matchRoute(path, point, reachable);
      if (local.meters > tolerance) return;
      const advanced = local.traveled >= lastProgress.current;
      const traveled = Math.max(lastProgress.current, local.traveled);
      lastProgress.current = traveled;
      if (path.total - traveled <= 28 &&
          distance(point, path.points[path.points.length - 1]) <= Math.max(22, accuracy)) {
        finish("You’ve arrived.");
        playNavigationCue("You’ve arrived at your destination.");
        return;
      }
      setProgress((previous) => advanced || !previous
        ? { traveled, index: local.index, point: local.point, snapped: local.point, fixTimestamp: when }
        : { ...previous, snapped: local.point, fixTimestamp: when });
      const stepIndex = trip.route.steps.findIndex((step, index) =>
        index > 0 && path.meters[step.start_index] > traveled + 1);
      const step = trip.route.steps[stepIndex];
      if (!step || stepIndex <= cue.current) return;
      const meters = path.meters[step.start_index] - traveled;
      const walking = trip.transport === "walk" || trip.transport === "hike";
      const lead = walking
        ? Math.min(40, Math.max(25, (location.speed ?? 0) * 15))
        : Math.min(500, Math.max(150, (location.speed ?? 0) * 12));
      if (meters > lead) return;
      cue.current = stepIndex;
      playNavigationCue(`In ${Math.round(meters)} meters. ${step.instruction}`);
      return;
    }

    const origin = isPoint(trip.origin) ? trip.origin : path.points[0];
    if (lastProgress.current < 70 && distance(point, origin) <= tolerance + 20) {
      resetOffRoute();
      return;
    }
    if (!state.since) state.since = when;
    state.count++;
    if (state.count < 3 || when - state.since < 5000 || now < state.retryAt || reroute.current) return;
    const controller = new AbortController();
    reroute.current = controller;
    state.retryAt = now + 30000;
    setNotice("Finding a new route…");
    requestRoutes(point, trip.place, trip.transport, trip.avoid, "reroute", controller.signal)
      .then(([route]) => {
        if (controller.signal.aborted) return;
        const current = activeTrip.current;
        if (!current || current.route !== trip.route) return;
        commitTrip({ ...current, route, origin: point });
        setNotice("");
      }).catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        const seconds = Number((reason as { response?: { headers?: Record<string, string> } })
          ?.response?.headers?.["retry-after"]);
        if (Number.isFinite(seconds) && seconds > 0) state.retryAt = Math.max(state.retryAt, Date.now() + seconds * 1000);
        setNotice(mapRequestError(reason, "Couldn’t find a new route. Navigation will retry."));
      }).finally(() => {
        if (reroute.current === controller) reroute.current = null;
      });
  // The trip lifecycle is keyed by the saved trip and each new location fix.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location, path, trip, tripKey]);

  function selectPlace(value: Place | null) {
    if (trip) return;
    setPlace(value);
    setPreview(false);
    setRoutes([]);
    setPending(false);
    setError("");
    setNotice("");
  }

  function start() {
    const route = routes[selected];
    if (!route || !place || !location || activeTrip.current) return;
    if (window.AudioContext) {
      try {
        audio.current ??= new AudioContext();
        void audio.current.resume().catch(() => undefined);
      } catch { /* Audio availability does not block navigation. */ }
    }
    const next = { place, route, origin: pointOf(location), ...options };
    drift.current.retryAt = 0;
    commitTrip(next);
    setPreview(false);
    setNotice("");
  }

  const displayedPlace = trip?.place ?? place;
  const step = trip?.route.steps.find(({ start_index }, index) =>
    index > 0 && path && path.meters[start_index] > (progress?.traveled ?? 0) + 1);
  const metersToStep = step && path ? path.meters[step.start_index] - (progress?.traveled ?? 0) : undefined;

  return {
    trip, displayedPlace, preview, setPreview, routes, selected, setSelected, pending, error, notice,
    setOptions, selectPlace, updatePlace: setPlace, start, finish, progress, path, step, metersToStep,
    retry: () => setRequestNumber((number) => number + 1),
  };
}
