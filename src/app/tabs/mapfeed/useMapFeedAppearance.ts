import { useEffect, useMemo, useState } from "react";
import type { StyleSpecification } from "@vis.gl/react-maplibre";
import type { Theme } from "@/reusables/design";
import { readMapFeedAppearance, subscribeToMapThemePreferences } from "@/reusables/hooks/mapThemes";

const mapTilerKey = "AqtwgEiGiqzjVxuM07x4";
export const mapFeedBuildingTiles = `https://api.maptiler.com/tiles/v3/tiles.json?key=${mapTilerKey}`;
const mobileLocationId = "chatterloop-current-location";

type Appearance = Awaited<ReturnType<typeof readMapFeedAppearance>>;

export function mapFeedTimeTheme(now: Date): Theme {
  return now.getHours() >= 6 && now.getHours() < 18 ? "light" : "dark";
}

export function nextMapFeedThemeChange(now: Date): Date {
  const hour = now.getHours();
  const day = now.getDate() + (hour >= 18 ? 1 : 0);
  const boundaryHour = hour >= 6 && hour < 18 ? 18 : 6;
  return new Date(now.getFullYear(), now.getMonth(), day, boundaryHour);
}

export function resolveMapFeedStyle(theme: Theme, style: Record<string, unknown> | undefined, buildingsVisible: boolean) {
  if (!style) {
    return {
      mapStyle: `https://api.maptiler.com/maps/${theme === "dark" ? "basic-v2-dark" : "basic-v2"}/style.json?key=${mapTilerKey}`,
      hasThemeBuildings: false,
    };
  }

  const mapStyle = JSON.parse(JSON.stringify(style).replace(
    /\{MAPTILER_API_KEY\}/g, encodeURIComponent(mapTilerKey),
  )) as StyleSpecification;
  // Web has its own GPS layers. Keep the theme's building paint and order.
  delete mapStyle.sources[mobileLocationId];
  mapStyle.layers = mapStyle.layers.filter((layer) =>
    layer.id !== mobileLocationId && (!("source" in layer) || layer.source !== mobileLocationId),
  );
  let hasThemeBuildings = false;
  for (const layer of mapStyle.layers) {
    if (layer.type === "fill-extrusion") {
      layer.layout = { ...layer.layout, visibility: buildingsVisible ? "visible" : "none" };
      hasThemeBuildings = true;
    }
  }
  return { mapStyle, hasThemeBuildings };
}

export function useMapFeedAppearance(appTheme: Theme, buildingsVisible: boolean) {
  const [appearance, setAppearance] = useState<Appearance | null>(null);
  const [clockTheme, setClockTheme] = useState(() => mapFeedTimeTheme(new Date()));

  useEffect(() => {
    let request = 0;
    const refresh = async () => {
      const current = ++request;
      const next = await readMapFeedAppearance().catch(() => ({
        dayNightCycle: false, buildingTransparency: true, locationMarker3D: false, theme: null,
      }));
      if (request !== current) return;
      if (next.dayNightCycle) setClockTheme(mapFeedTimeTheme(new Date()));
      setAppearance((previous) => {
        if (!previous || previous.theme?.id !== next.theme?.id) return next;
        if (previous.dayNightCycle === next.dayNightCycle &&
            previous.buildingTransparency === next.buildingTransparency &&
            previous.locationMarker3D === next.locationMarker3D) return previous;
        return { ...next, theme: previous.theme };
      });
    };
    void refresh();
    const unsubscribe = subscribeToMapThemePreferences(refresh);
    window.addEventListener("focus", refresh);
    return () => {
      ++request;
      unsubscribe();
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const dayNightCycle = appearance?.dayNightCycle ?? false;
  useEffect(() => {
    if (!dayNightCycle) return;
    let timer: number;
    const refresh = () => {
      const now = new Date();
      setClockTheme(mapFeedTimeTheme(now));
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, nextMapFeedThemeChange(now).getTime() - now.getTime());
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [dayNightCycle]);

  const theme = dayNightCycle ? clockTheme : appTheme;
  const style = theme === "dark" ? appearance?.theme?.dark_style : appearance?.theme?.light_style;
  const resolved = useMemo(() => resolveMapFeedStyle(theme, style, buildingsVisible),
    [theme, style, buildingsVisible]);
  return {
    ...resolved, ready: appearance !== null, theme,
    buildingTransparency: appearance?.buildingTransparency ?? true,
    locationMarker3D: appearance?.locationMarker3D ?? false,
  };
}
