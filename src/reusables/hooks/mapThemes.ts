import localforage from "localforage";
import envs from "./env_configs";
import { firstPartyClient } from "./requests";

export interface MapThemeInfo {
  id: number;
  name: string;
  description: string;
}

interface DownloadedTheme extends MapThemeInfo {
  light_style: Record<string, unknown>;
  dark_style: Record<string, unknown>;
}

export interface MapThemePreferences {
  selectedId: number | null;
  dayNightCycle: boolean;
  buildingTransparency: boolean;
  locationMarker3D: boolean;
}

const storage = localforage.createInstance({ name: "chatterloop", storeName: "map_themes" });
const preferencesChanged = "chatterloop:map-theme-preferences";
const endpoint = () => `${envs.USER_SERVICE_API}/api/maps/themes/`;
const options = (signal?: AbortSignal) => ({
  headers: { "x-access-token": localStorage.getItem("authtoken") },
  timeout: 12000,
  signal,
});

function isMapThemeInfo(value: unknown): value is MapThemeInfo {
  if (typeof value !== "object" || value === null) return false;
  const { id, name, description } = value as Partial<MapThemeInfo>;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 &&
    typeof name === "string" && !!name.trim() && typeof description === "string";
}

function isDownloadedTheme(value: unknown): value is DownloadedTheme {
  if (!isMapThemeInfo(value)) return false;
  const { light_style, dark_style } = value as Partial<DownloadedTheme>;
  return [light_style, dark_style].every((style) =>
    style?.version === 8 && typeof style.sources === "object" && style.sources !== null &&
    !Array.isArray(style.sources) && Array.isArray(style.layers) &&
    style.layers.every((layer) => typeof layer?.id === "string" && typeof layer?.type === "string"),
  );
}

export async function listMapThemes(signal?: AbortSignal): Promise<MapThemeInfo[]> {
  const { data } = await firstPartyClient.get<unknown>(endpoint(), options(signal));
  if (!Array.isArray(data) || !data.every(isMapThemeInfo)) {
    throw new Error("Invalid map theme catalog.");
  }
  return data;
}

export async function downloadMapTheme(id: number): Promise<MapThemeInfo> {
  const { data } = await firstPartyClient.get<unknown>(`${endpoint()}${id}/`, options());
  if (!isDownloadedTheme(data) || data.id !== id) throw new Error("Invalid map theme download.");
  await storage.setItem(`theme:${id}`, data);
  return { id, name: data.name, description: data.description };
}

export async function readMapThemeSettings() {
  const saved: MapThemeInfo[] = [];
  await storage.iterate<unknown, void>((value, key) => {
    if (key.startsWith("theme:") && isDownloadedTheme(value)) {
      const { id, name, description } = value;
      saved.push({ id, name, description });
    }
  });
  const preferences = await storage.getItem<MapThemePreferences>("preferences");
  return {
    saved,
    preferences: {
      selectedId: saved.find((theme) => theme.id === preferences?.selectedId)?.id ?? null,
      dayNightCycle: preferences?.dayNightCycle === true,
      buildingTransparency: preferences?.buildingTransparency !== false,
      locationMarker3D: preferences?.locationMarker3D === true,
    },
  };
}

export async function saveMapThemePreferences(preferences: MapThemePreferences) {
  await storage.setItem("preferences", preferences);
  window.dispatchEvent(new Event(preferencesChanged));
}

export function subscribeToMapThemePreferences(onChange: () => void) {
  window.addEventListener(preferencesChanged, onChange);
  return () => window.removeEventListener(preferencesChanged, onChange);
}

export async function readMapFeedAppearance() {
  const preferences = await storage.getItem<MapThemePreferences>("preferences");
  const selected = preferences?.selectedId;
  const saved = selected == null ? null : await storage.getItem<unknown>(`theme:${selected}`);
  return {
    dayNightCycle: preferences?.dayNightCycle === true,
    buildingTransparency: preferences?.buildingTransparency !== false,
    locationMarker3D: preferences?.locationMarker3D === true,
    theme: isDownloadedTheme(saved) && saved.id === selected ? saved : null,
  };
}
