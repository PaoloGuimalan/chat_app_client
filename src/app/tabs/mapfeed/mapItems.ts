import { useEffect, useRef, useState } from "react";
import { Point, type Map as LibreMap } from "maplibre-gl";
import envs from "@/reusables/hooks/env_configs";
import { firstPartyClient } from "@/reusables/hooks/requests";
import type { Place } from "./mapNavigation";
import type { CalendarEvent } from "@/app/calendar/calendarApi";

export interface ItemIcon { key: string; label: string; glyph: string; image_url: string | null }
export interface ItemSource {
  entity_id: string; type: string; realm_type?: string | null; handle: string; name: string;
  avatar_url: string | null; map_path: string | null;
  is_verified?: boolean;
  can_create?: boolean; can_save_private?: boolean;
}
export type Audience = "private" | "connections" | "members";
export const itemPriorities = ["main", "high", "scheduled", "low"] as const;
export type ItemPriority = typeof itemPriorities[number];
export interface EventMapPin {
  id: string; place_id: string | null; latitude: number; longitude: number;
  effective_priority: "main" | "high"; opacity: number; marker_badge: "clock" | "play";
  host: CalendarEvent["host"]; events: CalendarEvent[];
}
export interface MapItem extends Place {
  id: string; description: string; icon_key: string; icon: ItemIcon;
  audience: Audience; source: ItemSource; can_edit: boolean; priority?: ItemPriority;
  place?: Place | null;
  use_custom_place_icon?: boolean;
}
export interface ItemDraft extends Place {
  id?: string; description: string; icon_key: string; audience: Audience; entity_id?: string; priority: ItemPriority;
  use_custom_place_icon?: boolean;
}
interface Page<T> { results: T[]; next: string | null }
interface Sources extends Page<ItemSource> { personal: ItemSource }
const url = (path: string) => envs.USER_SERVICE_API + "/api/maps/" + path;
const options = (signal?: AbortSignal) => ({
  timeout: 15000, signal, headers: { "x-access-token": localStorage.getItem("authtoken") },
});
export const audienceLabel = (audience: Audience, realm: boolean) =>
  audience === "private" ? (realm ? "Private" : "Only me") : audience === "members" ? "Members" : "Connections";
export const priorityLabel = (priority: ItemPriority) => priority[0].toUpperCase() + priority.slice(1);

export function isMapItem(place: Place | null): place is MapItem {
  return Boolean(place && "id" in place && "icon" in place && "source" in place);
}

export async function getItemSources(signal: AbortSignal) {
  const results: ItemSource[] = [];
  let page = 1;
  while (!signal.aborted) {
    const { data } = await firstPartyClient.get<Sources>(url("items/sources/"),
      { ...options(signal), params: { page, page_size: 50 } });
    results.push(...data.results);
    if (!data.next) return { personal: data.personal, results };
    page++;
  }
  throw new DOMException("Request cancelled", "AbortError");
}
export async function getItemIcons(signal: AbortSignal) {
  return (await firstPartyClient.get<{ icons: ItemIcon[] }>(url("pin-icons/"), options(signal))).data.icons;
}
export async function getPlaceDetails(id: string, signal: AbortSignal, handle?: string) {
  return (await firstPartyClient.get<Place>(url("places/" + encodeURIComponent(id) + "/"),
    { ...options(signal), params: { handle } })).data;
}
export async function getPlaceBookmarks(id: string, page: number, signal: AbortSignal,
  source: "connections" | "realms", handle?: string,
) {
  return (await firstPartyClient.get<Page<ItemSource> & { count: number }>(
    url("places/" + encodeURIComponent(id) + "/bookmarks/"), { ...options(signal), params: { page, source, handle } },
  )).data;
}
export async function getItems(filter: Record<string, string>, page: number, signal: AbortSignal) {
  return (await firstPartyClient.get<Page<MapItem>>(url("items/"), { ...options(signal), params: { ...filter, page } })).data;
}
export async function saveMapItem(draft: ItemDraft, existing?: MapItem) {
  const { name, description, address, icon_key, audience, priority, place_id, place_token, use_custom_place_icon } = draft;
  const fields = { name, description, address, icon_key, audience, priority, use_custom_place_icon };
  const response = existing
    ? await firstPartyClient.patch<MapItem>(url("items/" + existing.id + "/"), fields, options())
    : await firstPartyClient.post<MapItem>(url("items/"), { ...fields, id: draft.id, entity_id: draft.entity_id, place_id, place_token,
        latitude: draft.latitude, longitude: draft.longitude }, options());
  return response.data;
}
export async function deleteMapItem(item: MapItem) {
  await firstPartyClient.delete(url("items/" + item.id + "/"), options());
}
export function itemError(error: unknown, fallback: string) {
  const body = (error as { response?: { data?: Record<string, unknown> } })?.response?.data;
  if (body && typeof body === "object") {
    for (const value of Object.values(body)) {
      if (typeof value === "string") return value;
      if (Array.isArray(value) && typeof value[0] === "string") return value[0];
    }
  }
  return fallback;
}

function groundFootprint(map: LibreMap, bounds: ReturnType<LibreMap["getBounds"]>) {
  if (!map.getPitch() && !map.getBearing()) return undefined;
  const { clientWidth: width, clientHeight: height } = map.getCanvas();
  let top = 0;
  if (!map.transform.isPointOnMapSurface(new Point(0, 0))) {
    let bottom = height;
    while (bottom - top > 1) {
      const y = Math.floor((top + bottom) / 2);
      if (map.transform.isPointOnMapSurface(new Point(0, y))) bottom = y;
      else top = y;
    }
    top = bottom;
  }
  const footprint = [[0, top], [width, top], [width, height], [0, height]].map(([x, y]) => map.unproject([x, y]));
  if (new Set(footprint.map((point) => point.toArray().join(","))).size !== 4 ||
    footprint.some((point) => point.lat < bounds.getSouth() || point.lat > bounds.getNorth() ||
      point.lng < bounds.getWest() || point.lng > bounds.getEast())) return undefined;
  return JSON.stringify(footprint.map((point) => point.wrap().toArray()));
}

export function useViewportItems(map: LibreMap | null, handle: string | undefined, revision: string, includeEvents: boolean) {
  const [items, setItems] = useState<MapItem[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [eventPins, setEventPins] = useState<EventMapPin[]>([]);
  const [source, setSource] = useState<ItemSource | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const activeRequest = useRef<AbortController>();
  useEffect(() => {
    if (!map) return;
    let timer: number | undefined;
    let request: AbortController | undefined;
    let last = "";
    let disposed = false;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        const bounds = map.getBounds();
        const zoom = map.getZoom();
        const west = bounds.getSouthWest().wrap().lng;
        const east = bounds.getNorthEast().wrap().lng;
        const fullWorld = bounds.getEast() - bounds.getWest() >= 360 || west === east;
        const params = {
          handle, zoom, include_events: includeEvents || undefined,
          west: fullWorld ? -180 : west, east: fullWorld ? 180 : east,
          south: bounds.getSouth(), north: bounds.getNorth(),
          footprint: fullWorld ? undefined : groundFootprint(map, bounds),
        };
        const key = [params.west, params.east, params.south, params.north, map.getBearing(), map.getPitch()]
          .map((v) => v.toFixed(5)).join(",") + ":" + zoom.toFixed(5);
        if (key === last) return;
        request?.abort();
        const current = new AbortController();
        request = current;
        activeRequest.current = current;
        last = key;
        try {
          const { data } = await firstPartyClient.get<{
            items: MapItem[]; source: ItemSource | null; places?: Place[]; event_pins?: EventMapPin[];
          }>(
            url("items/viewport/"), { ...options(current.signal), params });
          if (disposed || current.signal.aborted) return;
          setItems(data.items); setSource(data.source); setUnavailable(false);
          setPlaces(data.places ?? []);
          setEventPins(data.event_pins ?? []);
        } catch (error) {
          if (disposed || current.signal.aborted) return;
          last = "";
          setItems([]);
          setPlaces([]);
          setEventPins([]);
          setUnavailable((error as { response?: { status?: number } })?.response?.status === 404);
        }
      }, 320);
    };
    map.on("moveend", schedule);
    map.on("resize", schedule);
    const refreshEvents = includeEvents ? window.setInterval(() => {
      if (!document.hidden) { last = ""; schedule(); }
    }, 60_000) : undefined;
    schedule();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.clearInterval(refreshEvents);
      request?.abort();
      map.off("moveend", schedule);
      map.off("resize", schedule);
    };
  }, [map, handle, revision, includeEvents]);

  function applyItemChange(id: string, saved?: MapItem) {
    activeRequest.current?.abort();
    setItems((previous) => saved
      ? previous.map((item) => item.id === id ? saved : item)
      : previous.filter((item) => item.id !== id));
  }

  return { items, places, eventPins, source, unavailable, applyItemChange };
}
