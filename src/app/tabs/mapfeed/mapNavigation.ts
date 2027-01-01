import envs from "@/reusables/hooks/env_configs";
import { firstPartyClient } from "@/reusables/hooks/requests";
import type { ItemIcon, ItemSource } from "./mapItems";

export type Point = [longitude: number, latitude: number];
export type Focus = "free" | "follow" | "auto";
export type Transport = "drive" | "motorcycle" | "scooter" | "walk" | "hike" | "transit";
export type Avoid = "tolls" | "ferries" | "highways";
export type NavigationAudio = "Voice" | "Tone" | "Off";
export type PlaceType = "amenity" | "building" | "street" | "suburb" | "district" | "postcode" |
  "city" | "county" | "state" | "country" | "unknown";

export interface Place {
  longitude: number;
  latitude: number;
  name: string;
  address: string;
  dropped?: boolean;
  place_id?: string | null;
  place_token?: string;
  is_verified?: boolean;
  type?: PlaceType;
  connection_bookmarks?: { count: number; people: ItemSource[] } | null;
  realm_bookmarks?: Place["connection_bookmarks"];
  personal_bookmark_icon?: ItemIcon | null;
  realm_bookmark_icon?: ItemIcon | null;
  is_saved_by_viewer?: boolean;
  event_destination?: { pin_id: string; event_id: string; occurrence_id: string | null };
}

export interface RouteStep {
  instruction: string;
  maneuver: string;
  start_index: number;
  end_index: number;
}

export interface Route {
  geometry: { type: "LineString"; coordinates: Point[] };
  distance_meters: number;
  duration_seconds: number;
  label: string;
  reason: string;
  steps: RouteStep[];
  has_tolls: boolean;
  uses_ferry: boolean;
  attribution?: unknown;
  alternatives?: Route[];
}

export interface Trip {
  place: Place;
  route: Route;
  transport: Transport;
  avoid: Avoid[];
  origin?: Point;
}

export const transports: Record<Transport, { label: string; icon: string }> = {
  drive: { label: "Car", icon: "directions_car" },
  motorcycle: { label: "Motorcycle", icon: "two_wheeler" },
  scooter: { label: "Scooter", icon: "electric_scooter" },
  walk: { label: "Walk", icon: "directions_walk" },
  hike: { label: "Hike", icon: "hiking" },
  transit: { label: "Transit", icon: "directions_transit" },
};
export const casualTransports: Transport[] = ["walk", "hike", "transit"];
export const drivingTransports: Transport[] = ["drive", "motorcycle", "scooter"];
export const avoidLabels: Record<Avoid, string> = {
  tolls: "Avoid tolls", ferries: "Avoid ferries", highways: "Avoid highways",
};

export const pointOf = (coordinate: { longitude: number; latitude: number }): Point =>
  [coordinate.longitude, coordinate.latitude];

export function isPoint(value: unknown): value is Point {
  return Array.isArray(value) && value.length === 2 &&
    Number.isFinite(value[0]) && Math.abs(value[0]) <= 180 &&
    Number.isFinite(value[1]) && Math.abs(value[1]) <= 90;
}

function isRoute(value: unknown): value is Route {
  const route = value as Partial<Route> | null;
  return !!route && route.geometry?.type === "LineString" &&
    Array.isArray(route.geometry.coordinates) && route.geometry.coordinates.length >= 2 &&
    route.geometry.coordinates.every(isPoint) &&
    Number.isFinite(route.distance_meters) && Number.isFinite(route.duration_seconds) &&
    Array.isArray(route.steps) && route.steps.every((step) =>
      typeof step?.instruction === "string" && Number.isInteger(step.start_index) &&
      Number.isInteger(step.end_index) && step.start_index >= 0 &&
      step.end_index >= step.start_index && step.end_index < route.geometry!.coordinates.length);
}

export function isPlace(value: unknown): value is Place {
  const place = value as Partial<Place> | null;
  return !!place && typeof place.name === "string" && typeof place.address === "string" &&
    isPoint([place.longitude, place.latitude]);
}

const url = (resource: string) => `${envs.USER_SERVICE_API}/api/maps/${resource}`;
const requestOptions = (signal?: AbortSignal) => ({
  headers: { "x-access-token": localStorage.getItem("authtoken") },
  timeout: 45000,
  signal,
});

export async function searchPlaces(query: string, signal: AbortSignal) {
  const { data } = await firstPartyClient.get<{ places: Place[] }>(url("places"), {
    ...requestOptions(signal), params: { q: query, limit: 6 }, timeout: 12000,
  });
  if (!Array.isArray(data?.places)) throw new Error("Invalid place results.");
  return data.places.filter(isPlace);
}

export async function saveRouteDestination(placeToken: string) {
  const { data } = await firstPartyClient.post<Place>(url("places/destination/"),
    { place_token: placeToken }, { ...requestOptions(), timeout: 12000 });
  return data;
}

export async function requestRoutes(
  origin: Point, place: Pick<Place, "longitude" | "latitude">, mode: Transport, avoid: Avoid[],
  purpose: "preview" | "reroute", signal: AbortSignal,
) {
  const { data } = await firstPartyClient.post<Route>(url("directions"), {
    origin: { longitude: origin[0], latitude: origin[1] },
    destination: { longitude: place.longitude, latitude: place.latitude },
    mode, avoid, purpose,
  }, requestOptions(signal));
  if (!isRoute(data)) throw new Error("Invalid directions.");
  return [data, ...(purpose === "preview" && Array.isArray(data.alternatives)
    ? data.alternatives.filter(isRoute) : [])];
}

export function mapRequestError(error: unknown, fallback: string) {
  const message = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof message === "string" ? message : fallback;
}

export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const radians = Math.PI / 180;
export const angleDelta = (from: number, to: number) => ((to - from + 540) % 360) - 180;

export function distance(a: Point, b: Point) {
  const lat = (b[1] - a[1]) * radians;
  const lng = angleDelta(a[0], b[0]) * radians;
  const h = Math.sin(lat / 2) ** 2 +
    Math.cos(a[1] * radians) * Math.cos(b[1] * radians) * Math.sin(lng / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(clamp(h, 0, 1)));
}

export function nearestSegment(point: Point, start: Point, end: Point, maxFraction = 1) {
  const scale = Math.cos(point[1] * radians);
  const lng = angleDelta(start[0], end[0]);
  const x = lng * scale;
  const y = end[1] - start[1];
  const length = x * x + y * y;
  const fraction = length
    ? clamp((angleDelta(start[0], point[0]) * scale * x + (point[1] - start[1]) * y) / length, 0, maxFraction)
    : 0;
  const snapped: Point = [((start[0] + lng * fraction + 540) % 360) - 180, start[1] + y * fraction];
  return { point: snapped, fraction, meters: distance(point, snapped) };
}

export function measureRoute(route: Route) {
  const points = route.geometry.coordinates;
  const meters = [0];
  for (let index = 1; index < points.length; index++) {
    meters.push(meters[index - 1] + distance(points[index - 1], points[index]));
  }
  return { points, meters, total: meters[meters.length - 1] };
}

export function matchRoute(path: ReturnType<typeof measureRoute>, point: Point, maxTraveled = Infinity) {
  let closest: { index: number; point: Point; traveled: number; meters: number } | undefined;
  for (let index = 0; index < path.points.length - 1 && path.meters[index] <= maxTraveled; index++) {
    const start = path.meters[index];
    const length = path.meters[index + 1] - start;
    const maxFraction = length ? Math.min(1, (maxTraveled - start) / length) : 0;
    const segment = nearestSegment(point, path.points[index], path.points[index + 1], maxFraction);
    if (!closest || segment.meters < closest.meters) {
      closest = { ...segment, index, traveled: start + segment.fraction * length };
    }
  }
  return closest!;
}

export function followZoom(speed: number | null) {
  return speed == null || !Number.isFinite(speed) ? 17 : 18 - 1.25 * clamp((speed * 3.6 - 5) / 100, 0, 1);
}

export function readMapCache<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") as T | null; }
  catch { return null; }
}

export function writeMapCache(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* Mapping works with browser storage disabled. */ }
}

export function readTrip(key: string): Trip | null {
  const trip = readMapCache<Trip>(key);
  return trip && isPlace(trip.place) && isRoute(trip.route) &&
    Object.prototype.hasOwnProperty.call(transports, trip.transport) && Array.isArray(trip.avoid) ? trip : null;
}

export const navigationAudioKey = "chatterloop:map-navigation-audio";
export const markerFocusTransitionKey = "chatterloop:map-marker-focus-transition";
export function readMarkerFocusTransition() {
  return readMapCache<boolean>(markerFocusTransitionKey) !== false;
}

export function readNavigationAudio(): NavigationAudio {
  const value = readMapCache<NavigationAudio>(navigationAudioKey);
  return value === "Tone" || value === "Off" ? value : "Voice";
}
