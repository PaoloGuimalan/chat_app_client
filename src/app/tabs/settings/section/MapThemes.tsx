import { useEffect, useId, useState } from "react";
import Skeleton, { SkeletonTheme } from "react-loading-skeleton";
import { Card, Icon } from "@/reusables/design";
import {
  downloadMapTheme,
  listMapThemes,
  readMapThemeSettings,
  saveMapThemePreferences,
  type MapThemeInfo,
  type MapThemePreferences,
} from "@/reusables/hooks/mapThemes";

const row = "tw-flex tw-w-full tw-items-center tw-gap-3 tw-rounded-[var(--r-sm)] tw-px-3 tw-py-3 tw-text-left tw-text-[var(--text)]";
const action = "tw-shrink-0 tw-cursor-pointer tw-rounded-[var(--r-sm)] tw-border-0 tw-bg-transparent tw-p-2 tw-text-[var(--brand)] hover:tw-bg-[var(--surface-hover)] disabled:tw-opacity-50";
const secondary = "tw-text-[12px] tw-text-[var(--text-2)]";

export function MapSettingSwitch({ label, description, checked, disabled, onChange }: {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  const descriptionId = useId();
  return <div className="tw-flex tw-items-center tw-justify-between tw-gap-3">
    <div>
      <div className="tw-text-[14px] tw-font-semibold">{label}</div>
      <div id={descriptionId} className={secondary}>{description}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-describedby={descriptionId}
      aria-checked={checked}
      disabled={disabled}
      onClick={onChange}
      className="tw-relative tw-h-[22px] tw-w-10 tw-shrink-0 tw-cursor-pointer tw-rounded-full tw-border-0 tw-transition-colors disabled:tw-opacity-50"
      style={{ background: checked ? "var(--brand)" : "var(--border-2)" }}
    >
      <span className="tw-absolute tw-top-0.5 tw-h-[18px] tw-w-[18px] tw-rounded-full tw-bg-white tw-transition-transform"
        style={{ left: 2, transform: checked ? "translateX(18px)" : undefined }} />
    </button>
  </div>;
}

function ThemeDetails({ name, description, icon, selected = false }: {
  name: string;
  description: string;
  icon: string;
  selected?: boolean;
}) {
  return <>
    <Icon n={icon} s={20} c={selected ? "var(--brand)" : "var(--text-2)"} />
    <span className="tw-flex tw-min-w-0 tw-flex-1 tw-flex-col tw-gap-0.5">
      <span className="tw-text-[14px] tw-font-semibold tw-break-words">{name}</span>
      <span className={secondary + " tw-break-words"}>{description}</span>
    </span>
  </>;
}

export default function MapThemes() {
  const [catalog, setCatalog] = useState<MapThemeInfo[] | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [saved, setSaved] = useState<MapThemeInfo[] | null>(null);
  const [preferences, setPreferences] = useState<MapThemePreferences>({
    selectedId: null,
    dayNightCycle: false,
    buildingTransparency: true,
    locationMarker3D: false,
  });
  const [localError, setLocalError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState<Set<number>>(() => new Set());
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    readMapThemeSettings().then((settings) => {
      if (!active) return;
      setSaved(settings.saved);
      setPreferences(settings.preferences);
    }).catch(() => {
      if (active) setLocalError(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    listMapThemes(controller.signal).then((themes) => {
      if (!controller.signal.aborted) setCatalog(themes);
    }).catch(() => {
      if (!controller.signal.aborted) setCatalogError(true);
    });
    return () => controller.abort();
  }, [catalogAttempt]);

  async function save(next: MapThemePreferences) {
    setNotice("");
    setSaving(true);
    try {
      await saveMapThemePreferences(next);
      setPreferences(next);
    } catch {
      setNotice("Couldn’t save the map theme setting.");
    } finally {
      setSaving(false);
    }
  }

  async function download(theme: MapThemeInfo) {
    const { id, name } = theme;
    setNotice("");
    setDownloading((previous) => new Set(previous).add(id));
    try {
      const downloaded = await downloadMapTheme(id);
      setSaved((previous) => [...(previous ?? []).filter((item) => item.id !== id), downloaded]);
    } catch {
      setNotice(`Couldn’t download ${name}.`);
    } finally {
      setDownloading((previous) => new Set([...previous].filter((value) => value !== id)));
    }
  }

  const available = catalog?.filter(({ id }) => !saved?.some((theme) => theme.id === id)) ?? [];
  const localChoices = [
    { id: null, name: "Default", description: "The original street map with simple colors and clear labels." },
    ...(saved ?? []).slice().sort((a, b) => a.name.localeCompare(b.name)),
  ];

  return (
    <div className="tw-flex tw-w-full tw-flex-col tw-gap-4 tw-text-left">
      <h2 className="tw-m-0 tw-text-[16px] tw-font-semibold">Themes</h2>
      <Card pad={12}>
        <MapSettingSwitch label="Day and Night cycle" description="Light from 6 AM to 6 PM local time, dark overnight."
          checked={preferences.dayNightCycle} disabled={saving || saved === null}
          onChange={() => void save({ ...preferences, dayNightCycle: !preferences.dayNightCycle })} />
      </Card>
      <p className={secondary + " tw-m-0"}>
        {preferences.dayNightCycle
          ? "The app and navigation keep their own theme."
          : "Map Feed follows the app’s Light or Dark mode."}
      </p>
      <Card pad={12}>
        <label className="tw-flex tw-items-center tw-justify-between tw-gap-3">
          <span>
            <strong className="tw-block tw-text-[14px]">Building transparency</strong>
            <span className={secondary}>See through 3D buildings during an active route.</span>
          </span>
          <input type="checkbox" aria-label="Building transparency" checked={preferences.buildingTransparency}
            disabled={saving || saved === null}
            onChange={(event) => void save({ ...preferences, buildingTransparency: event.target.checked })} />
        </label>
      </Card>
      <Card pad={12}>
        <MapSettingSwitch label="3D location marker" description="Show a floating pin above buildings in 3D."
          checked={preferences.locationMarker3D} disabled={saving || saved === null}
          onChange={() => void save({ ...preferences, locationMarker3D: !preferences.locationMarker3D })} />
      </Card>
      {notice && <p role="alert" className={secondary + " tw-m-0"}>{notice}</p>}

      <section aria-labelledby="saved-map-themes">
        <h3 id="saved-map-themes" className="tw-mt-0 tw-mb-2 tw-text-[13px] tw-font-semibold">Saved on this device</h3>
        <Card pad={4}>
          {localChoices.map((theme) => {
            const selected = preferences.selectedId === theme.id;
            return <button
              key={theme.id ?? "default"}
              type="button"
              aria-pressed={selected}
              disabled={saving || saved === null}
              onClick={() => { if (!selected) void save({ ...preferences, selectedId: theme.id }); }}
              className={row + " tw-cursor-pointer tw-border-0 hover:tw-bg-[var(--surface-hover)]"}
              style={{ background: selected ? "var(--brand-soft)" : "transparent" }}
            >
              <ThemeDetails {...theme} icon={theme.id === null ? "map" : "location_city"} selected={selected} />
              <Icon n={selected ? "check_circle" : "radio_button_unchecked"} s={20}
                c={selected ? "var(--brand)" : "var(--text-3)"} />
            </button>;
          })}
          {localError && <p role="alert" className={secondary + " tw-m-0 tw-p-3"}>Couldn’t read saved themes.</p>}
        </Card>
      </section>

      <section aria-labelledby="available-map-themes">
        <h3 id="available-map-themes" className="tw-mt-0 tw-mb-2 tw-text-[13px] tw-font-semibold">Available to download</h3>
        <Card pad={4}>
          {catalogError ? (
            <div className={row}>
              <span className={secondary + " tw-flex-1"}>Couldn’t load available themes.</span>
              <button type="button" className={action} onClick={() => {
                setCatalogError(false);
                setCatalogAttempt((value) => value + 1);
              }}>Retry</button>
            </div>
          ) : catalog === null || (saved === null && !localError) ? (
            <div aria-label="Loading themes" role="status">
              <SkeletonTheme baseColor="var(--surface-2)" highlightColor="var(--surface-hover)">
                {[0, 1].map((index) => <div key={index} className={row} aria-hidden="true">
                  <Skeleton width={20} height={20} />
                  <div className="tw-flex-1"><Skeleton width="45%" height={12} /><br /><Skeleton width="75%" height={10} /></div>
                  <Skeleton width={24} height={24} />
                </div>)}
              </SkeletonTheme>
            </div>
          ) : available.length === 0 ? (
            <p className={secondary + " tw-m-0 tw-p-3"}>
              {catalog.length === 0 ? "No themes available to download." : "All available themes are saved on this device."}
            </p>
          ) : available.map((theme) => (
            <div key={theme.id} className={row}>
              <ThemeDetails {...theme} icon="location_city" />
              <button type="button" className={action} title={`Download ${theme.name}`}
                aria-label={`Download ${theme.name}`} aria-busy={downloading.has(theme.id)}
                disabled={saved === null || downloading.has(theme.id)} onClick={() => void download(theme)}>
                <Icon n={downloading.has(theme.id) ? "hourglass_empty" : "download"} s={22} />
              </button>
            </div>
          ))}
        </Card>
      </section>
    </div>
  );
}
