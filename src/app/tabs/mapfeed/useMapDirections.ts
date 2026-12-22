import { useEffect, useMemo, useRef, useState } from "react";
import type { ICoordinatesAnchor } from "@/reusables/vars/interfaces";
import {
  distance, mapRequestError, matchRoute, measureRoute, pointOf, readNavigationAudio,
  readTrip, requestRoutes, writeMapCache,
  type Avoid, type Place, type Point, type Route, type Transport,
} from "./mapNavigation";

interface TripProgress {
  traveled: number;
  index: number;
  point: Point;
  snapped?: Point;
}

export function useMapDirections(account: string, location: ICoordinatesAnchor | null) {
  const tripKey = `chatterloop:map-active-trip:${account}`;
  const [trip, setTrip] = useState(() => readTrip(tripKey));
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
  const path = useMemo(() => trip && measureRoute(trip.route), [trip]);
  const ready = Boolean(location);

  useEffect(() => {
    if (!preview || !place || !ready || trip) return;
    const controller = new AbortController();
    setPending(true);
    setError("");
    setRoutes([]);
    setSelected(0);
    const timer = window.setTimeout(() => {
      const current = locationRef.current;
      if (!current) return;
      requestRoutes(pointOf(current), place, options.transport, options.avoid, "preview", controller.signal)
        .then((response) => {
          if (!controller.signal.aborted) setRoutes(response);
        }).catch((reason: unknown) => {
          if (!controller.signal.aborted) setError(mapRequestError(reason, "Couldn’t load directions."));
        }).finally(() => {
          if (!controller.signal.aborted) setPending(false);
        });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [place, preview, ready, options, trip, requestNumber]);

  useEffect(() => {
    lastProgress.current = 0;
    drift.current.since = 0;
    drift.current.count = 0;
    drift.current.lastFix = 0;
    cue.current = -1;
    setProgress(null);
    return () => { reroute.current?.abort(); reroute.current = null; };
  }, [trip]);

  useEffect(() => () => {
    if (cue.current >= 0) window.speechSynthesis?.cancel();
    if (audio.current) void audio.current.close().catch(() => undefined);
  }, []);

  function finish(message = "") {
    reroute.current?.abort();
    reroute.current = null;
    writeMapCache(tripKey, null);
    if (cue.current >= 0) window.speechSynthesis?.cancel();
    setTrip(null);
    setPlace(null);
    setPreview(false);
    setRoutes([]);
    setNotice(message);
  }

  useEffect(() => {
    if (!trip || !path || !location || document.hidden) return;
    const now = Date.now();
    const when = location.timestamp ?? now;
    const accuracy = location.accuracy ?? 0;
    const state = drift.current;
    if (when <= state.lastFix || now - when > 20000 || accuracy > 65) return;
    const point = pointOf(location);
    const match = matchRoute(path, point, lastProgress.current);
    const distanceLeft = Math.max(0, path.total - match.traveled);
    const destinationDistance = distance(point, pointOf(trip.place));
    state.lastFix = when;
    if (destinationDistance <= 35 && distanceLeft < 65) {
      finish("You’ve arrived.");
      return;
    }
    const tolerance = Math.max(30, Math.min(95, accuracy * 1.6 + (location.speed ?? 0)));
    if (match.meters <= tolerance) {
      state.count = 0;
      state.since = 0;
      const advanced = match.traveled >= lastProgress.current;
      lastProgress.current = Math.max(lastProgress.current, match.traveled);
      setProgress((previous) => advanced || !previous
        ? { traveled: lastProgress.current, index: match.index, point: match.point, snapped: match.point }
        : { ...previous, snapped: match.point });
      const stepIndex = trip.route.steps.findIndex((step, index) =>
        index > 0 && path.meters[step.start_index] > match.traveled + 1);
      const step = trip.route.steps[stepIndex];
      if (!step || stepIndex <= cue.current) return;
      const meters = path.meters[step.start_index] - match.traveled;
      const walking = trip.transport === "walk" || trip.transport === "hike";
      const lead = walking
        ? Math.min(40, Math.max(25, (location.speed ?? 0) * 15))
        : Math.min(500, Math.max(150, (location.speed ?? 0) * 12));
      if (meters > lead) return;
      cue.current = stepIndex;
      const mode = readNavigationAudio();
      if (mode === "Voice" && window.speechSynthesis && window.SpeechSynthesisUtterance) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(`In ${Math.round(meters)} meters. ${step.instruction}`));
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
      return;
    }

    setProgress((previous) => previous?.snapped ? { ...previous, snapped: undefined } : previous);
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
        const next = { ...trip, route };
        writeMapCache(tripKey, next);
        setTrip(next);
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
    if (!route || !place || !location) return;
    if (window.AudioContext) {
      try {
        audio.current ??= new AudioContext();
        void audio.current.resume().catch(() => undefined);
      } catch { /* Audio availability does not block navigation. */ }
    }
    const next = { place, route, ...options };
    drift.current.retryAt = 0;
    writeMapCache(tripKey, next);
    setTrip(next);
    setPreview(false);
    setNotice("");
  }

  const displayedPlace = trip?.place ?? place;
  const step = trip?.route.steps.find(({ start_index }, index) =>
    index > 0 && path && path.meters[start_index] > (progress?.traveled ?? 0) + 1);
  const metersToStep = step && path ? path.meters[step.start_index] - (progress?.traveled ?? 0) : undefined;

  return {
    trip, displayedPlace, preview, setPreview, routes, selected, setSelected, pending, error, notice,
    setOptions, selectPlace, start, finish, progress, path, step, metersToStep,
    retry: () => setRequestNumber((number) => number + 1),
  };
}
