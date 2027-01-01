import { LngLat, LngLatBounds, type GeoJSONSource, type LineLayerSpecification, type Map as LibreMap } from "maplibre-gl";
import type { ICoordinatesAnchor } from "@/reusables/vars/interfaces";
import { mapFeedBuildingTiles } from "./useMapFeedAppearance";
import { angleDelta, clamp, distance, isPoint, nearestSegment, pointOf, type Point, type Route } from "./mapNavigation";

const gps = "chatterloop-web-location";
const paths = "chatterloop-web-routes";
const featureCollection = { type: "FeatureCollection", features: [] } as const;
const buildingOpacity = new WeakMap<LibreMap, Map<string, unknown>>();
export const pitch3D = 60;

export function installMapLayers(map: LibreMap, dark: boolean, themeBuildings: boolean) {
  if (map.getSource(gps)) return;
  const layers = map.getStyle().layers;
  const firstLabel = layers.find((layer) => layer.type === "symbol")?.id;
  if (!themeBuildings) {
    map.addSource("chatterloop-web-buildings", { type: "vector", url: mapFeedBuildingTiles });
    map.addLayer({
      id: "chatterloop-web-3d-buildings", type: "fill-extrusion",
      source: "chatterloop-web-buildings", "source-layer": "building", minzoom: 15,
      layout: { visibility: "none" },
      paint: {
        "fill-extrusion-color": dark ? "#414651" : "#ddcfbd",
        "fill-extrusion-height": [
          "interpolate", ["linear"], ["zoom"], 15, 0, 16, ["number", ["get", "render_height"], 0],
        ],
        "fill-extrusion-base": ["number", ["get", "render_min_height"], 0],
      },
    });
  }
  // Keep the location above street labels and let 3D buildings occlude it.
  const buildings = map.getStyle().layers.filter((layer) => layer.type === "fill-extrusion");
  buildingOpacity.set(map, new Map(buildings.map(({ id }) => [
    id, map.getPaintProperty(id, "fill-extrusion-opacity") ?? 1,
  ])));
  buildings.forEach(({ id }) => map.moveLayer(id));
  map.addSource(gps, { type: "geojson", data: { ...featureCollection, features: [] } });
  map.addLayer({
    id: gps, type: "circle", source: gps,
    paint: {
      "circle-radius": 8, "circle-color": "#2cc38a", "circle-stroke-color": "#fff",
      "circle-stroke-width": 2, "circle-pitch-alignment": "viewport",
    },
  }, buildings[0]?.id);
  map.addSource(paths, { type: "geojson", data: { ...featureCollection, features: [] } });
  const routeLayer: LineLayerSpecification = {
    id: paths, type: "line", source: paths,
    filter: ["==", ["get", "dotted"], false],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["match", ["get", "kind"], "selected", "#1679ed", "traveled", "#95bdef", "#79a5db"],
      "line-opacity": ["match", ["get", "kind"], "selected", 1, "traveled", 0.68, 0.64],
      "line-width": ["match", ["get", "kind"], "selected", 6, "traveled", 6, 4],
    },
  };
  map.addLayer(routeLayer, firstLabel ?? gps);
  map.addLayer({
    ...routeLayer, id: paths + "-walking",
    filter: ["==", ["get", "dotted"], true],
    paint: { ...routeLayer.paint, "line-dasharray": [0.1, 2] },
  }, firstLabel ?? gps);
}

export function showBuildings(map: LibreMap, visible: boolean, translucent: boolean) {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== "fill-extrusion") continue;
    const visibility = visible ? "visible" : "none";
    if (map.getLayoutProperty(layer.id, "visibility") !== visibility) {
      map.setLayoutProperty(layer.id, "visibility", visibility);
    }
    const opacity = translucent ? 0.75 : buildingOpacity.get(map)?.get(layer.id) ?? 1;
    if (map.getPaintProperty(layer.id, "fill-extrusion-opacity") !== opacity) {
      map.setPaintProperty(layer.id, "fill-extrusion-opacity", opacity);
    }
  }
}

export function showFlatLocation(map: LibreMap, visible: boolean) {
  if (!map.getLayer(gps)) return;
  const visibility = visible ? "visible" : "none";
  if (map.getLayoutProperty(gps, "visibility") !== visibility) {
    map.setLayoutProperty(gps, "visibility", visibility);
  }
}

export function drawLocation(map: LibreMap, point: Point | null) {
  map.getSource<GeoJSONSource>(gps)?.setData({
    type: "FeatureCollection",
    features: point ? [{ type: "Feature", geometry: { type: "Point", coordinates: point }, properties: {} }] : [],
  });
}

export function drawRoutes(map: LibreMap, routes: Route[], selected: number, traveled?: Point[], dotted = false) {
  const feature = (coordinates: Point[], kind: string) => ({
    type: "Feature" as const, geometry: { type: "LineString" as const, coordinates }, properties: { kind, dotted },
  });
  const features = routes.flatMap((route, index) =>
    index === selected ? [] : [feature(route.geometry.coordinates, "alternate")]);
  if (routes[selected]) features.push(feature(routes[selected].geometry.coordinates, "selected"));
  if (traveled && traveled.length > 1) features.push(feature(traveled, "traveled"));
  map.getSource<GeoJSONSource>(paths)?.setData({ type: "FeatureCollection", features });
}

const drivableRoads = new Set(["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"]);
const roadLayerName = /\b(?:roads?|transportation|streets?)\b/i;

export function roadPosition(map: LibreMap, fix: ICoordinatesAnchor): Point {
  const gpsPoint = pointOf(fix);
  const { accuracy, heading, speed } = fix;
  if (!map.getSource(gps) || !isPoint(gpsPoint) ||
    accuracy == null || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 45) return gpsPoint;
  const screen = map.project(gpsPoint);
  if (!Number.isFinite(screen.x) || !Number.isFinite(screen.y)) return gpsPoint;
  // Downloadable themes can rename the road layers while keeping the same vector source layers.
  const layers = map.getStyle().layers.filter((layer) => layer.type === "line" &&
    (roadLayerName.test(layer.id) || roadLayerName.test((layer["source-layer"] ?? "").replace(/_/g, " ")))
  ).map((layer) => layer.id);
  if (!layers.length) return gpsPoint;
  const size = 96;
  const roads = map.queryRenderedFeatures([[screen.x - size, screen.y - size], [screen.x + size, screen.y + size]], { layers });
  const radius = clamp(accuracy * 1.5, 12, 30);
  const useHeading = speed != null && Number.isFinite(speed) && speed >= 3 &&
    heading != null && Number.isFinite(heading) && heading >= 0 && heading < 360;
  const latitudeScale = Math.cos(gpsPoint[1] * Math.PI / 180);
  let closest = gpsPoint;
  let bestScore = Infinity;
  for (const road of roads) {
    if (!drivableRoads.has(road.properties?.class)) continue;
    const geometry = road.geometry;
    const lines = geometry.type === "LineString" ? [geometry.coordinates] :
      geometry.type === "MultiLineString" ? geometry.coordinates : [];
    for (const line of lines) {
      for (let index = 1; index < line.length; index++) {
        const start = line[index - 1];
        const end = line[index];
        if (!isPoint(start) || !isPoint(end)) continue;
        const east = angleDelta(start[0], end[0]) * latitudeScale;
        const north = end[1] - start[1];
        if (east === 0 && north === 0) continue;
        const match = nearestSegment(gpsPoint, start, end);
        if (match.meters > radius) continue;

        let headingError = 0;
        if (useHeading) {
          const bearing = Math.atan2(east, north) * 180 / Math.PI;
          const forward = Math.abs(angleDelta(heading, bearing));
          const oneWay = String(road.properties.oneway);
          headingError = oneWay === "1" ? forward : oneWay === "-1" ? 180 - forward : Math.min(forward, 180 - forward);
          if (headingError > 60) continue;
        }
        const score = match.meters + headingError / 4;
        if (score < bestScore) {
          bestScore = score;
          closest = match.point;
        }
      }
    }
  }
  return closest;
}

export function showRouteOverview(
  map: LibreMap, route: Route, pitch: number, padding: { top: number; right: number; bottom: number; left: number },
  duration: number,
) {
  const points = route.geometry.coordinates;
  const bounds = new LngLatBounds();
  points.forEach((point) => bounds.extend(point));
  const camera = map.cameraForBounds(bounds, { maxZoom: 17, padding, bearing: 0 });
  if (!camera?.center || camera.zoom === undefined) return;
  const transform = map.transform.clone();
  transform.setPadding(padding);
  transform.setBearing(0);
  const center = bounds.getCenter();
  transform.setCenter(center);
  transform.setPitch(pitch);
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  let zoom = camera.zoom;
  while (zoom > 1) {
    transform.setZoom(zoom);
    if (points.every((point) => {
      const screen = transform.locationToScreenPoint(LngLat.convert(point));
      return screen.x >= padding.left - 1 && screen.x <= width - padding.right + 1 &&
        screen.y >= padding.top - 1 && screen.y <= height - padding.bottom + 1;
    })) break;
    zoom -= 0.25;
  }
  map.easeTo({ center, zoom, pitch, bearing: 0, padding, duration });
}

export function animateMarkerFocus(
  map: LibreMap, center: Point, zoom: number, pitch: number,
  padding: Required<ReturnType<LibreMap["getPadding"]>>, onComplete: () => void,
) {
  map.stop();
  const start = map.getCenter().toArray();
  const startZoom = map.getZoom();
  const startPitch = map.getPitch();
  const startPadding = map.getPadding();
  const meters = distance(start, center);
  const overviewZoom = Math.max(map.getMinZoom(), Math.min(
    startZoom - 0.9, zoom - 0.9, 15 - Math.log2(Math.max(1, meters / 510)),
  ));
  const flatten = startPitch > 0 ? 340 : 0;
  const overheadHold = 250;
  const pulseDuration = 330;
  const pulseInterval = pulseDuration + 50;
  const pulses = 2 * pulseInterval + pulseDuration;
  const glide = Math.min(900, 650 + meters * 0.08);
  const tilt = pitch > 0 ? 250 : 0;
  const zoomOutAt = flatten + overheadHold;
  const glideAt = zoomOutAt + pulses;
  const zoomInAt = glideAt + glide;
  const tiltAt = zoomInAt + pulses;
  const end = tiltAt + tilt;
  const started = performance.now();
  const ease = (t: number) => t * t * (3 - 2 * t);
  const mix = (from: number, to: number, t: number) => from + (to - from) * t;
  function pulse(elapsed: number) {
    const beat = Math.floor(elapsed / pulseInterval);
    const withinBeat = Math.min(1, (elapsed - beat * pulseInterval) / pulseDuration);
    return (beat + ease(withinBeat)) / 3;
  }

  let frame = requestAnimationFrame(step);
  let previousZoom: number, previousPitch: number, previousTravel: number;
  function step(now: number) {
    const elapsed = Math.max(0, now - started);
    if (elapsed >= end) {
      map.jumpTo({ center, zoom, pitch, padding });
      onComplete();
      return;
    }

    let cameraZoom = startZoom;
    let cameraPitch = 0;
    let travel = 0;
    if (elapsed < flatten) {
      cameraPitch = mix(startPitch, 0, ease(elapsed / flatten));
    } else if (elapsed >= tiltAt) {
      cameraZoom = zoom;
      cameraPitch = pitch * ease((elapsed - tiltAt) / tilt);
      travel = 1;
    } else if (elapsed >= zoomInAt) {
      cameraZoom = mix(overviewZoom, zoom, pulse(elapsed - zoomInAt));
      travel = 1;
    } else if (elapsed >= glideAt) {
      cameraZoom = overviewZoom;
      travel = ease((elapsed - glideAt) / glide);
    } else if (elapsed >= zoomOutAt) {
      cameraZoom = mix(startZoom, overviewZoom, pulse(elapsed - zoomOutAt));
    }

    if (cameraZoom !== previousZoom || cameraPitch !== previousPitch || travel !== previousTravel) {
      map.jumpTo({
        center: [start[0] + angleDelta(start[0], center[0]) * travel, mix(start[1], center[1], travel)],
        zoom: cameraZoom,
        pitch: cameraPitch,
        padding: {
          top: mix(startPadding.top ?? 0, padding.top, travel),
          right: mix(startPadding.right ?? 0, padding.right, travel),
          bottom: mix(startPadding.bottom ?? 0, padding.bottom, travel),
          left: mix(startPadding.left ?? 0, padding.left, travel),
        },
      });
      previousZoom = cameraZoom;
      previousPitch = cameraPitch;
      previousTravel = travel;
    }
    frame = requestAnimationFrame(step);
  }
  return () => cancelAnimationFrame(frame);
}

export function screenPoint(map: LibreMap, point: Point, rectangle: { left: number; top: number; right: number; bottom: number }) {
  const location = LngLat.convert(point);
  const screen = map.project(location);
  const center = map.getCenter();
  const camera = map.transform.getCameraLngLat();
  const bearing = map.getBearing() * Math.PI / 180;
  const north = location.lat - camera.lat;
  const east = angleDelta(camera.lng, location.lng) * Math.cos(center.lat * Math.PI / 180);
  const forward = north * Math.cos(bearing) + east * Math.sin(bearing);
  const behind = map.getPitch() > 0 && forward < 0 && screen.y < rectangle.top;
  const onScreen = !behind && screen.x >= rectangle.left && screen.x <= rectangle.right &&
    screen.y >= rectangle.top && screen.y <= rectangle.bottom;
  if (onScreen) return { x: screen.x, y: screen.y, onScreen };
  const cx = (rectangle.left + rectangle.right) / 2;
  const cy = (rectangle.top + rectangle.bottom) / 2;
  const dx = behind ? (east * Math.cos(bearing) - north * Math.sin(bearing)) * 1e6 : screen.x - cx;
  const dy = behind ? -forward * 1e6 : screen.y - cy;
  const ratio = Math.max(1, Math.abs(dx) / Math.max(1, cx - rectangle.left), Math.abs(dy) / Math.max(1, cy - rectangle.top));
  return { x: cx + dx / ratio, y: cy + dy / ratio, onScreen };
}
