import { useState } from "react";
import { Card, Icon } from "@/reusables/design";
import { navigationAudioKey, readNavigationAudio, writeMapCache, type NavigationAudio } from "../../mapfeed/mapNavigation";

const options = [
  { name: "Voice", icon: "record_voice_over", detail: "Read out upcoming navigation instructions." },
  { name: "Tone", icon: "notifications", detail: "Play a short sound for upcoming turns." },
  { name: "Off", icon: "volume_off", detail: "Keep navigation alerts silent." },
] as const;

export default function MapAudio() {
  const [value, setValue] = useState<NavigationAudio>(readNavigationAudio);
  return <div className="tw-flex tw-w-full tw-flex-col tw-gap-4 tw-text-left">
    <h2 className="tw-m-0 tw-text-[16px] tw-font-semibold">Audio &amp; Sound</h2>
    <Card pad={8}>
      {options.map(({ name, icon, detail }) => <label key={name}
        className="tw-flex tw-cursor-pointer tw-items-center tw-gap-3 tw-rounded-[var(--r-sm)] tw-p-3 hover:tw-bg-[var(--surface-hover)]">
        <Icon n={icon} c={value === name ? "var(--brand)" : "var(--text-2)"} />
        <span className="tw-flex-1"><strong className="tw-block tw-text-[14px]">{name}</strong>
          <span className="tw-text-[12px] tw-text-[var(--text-2)]">{detail}</span></span>
        <input type="radio" name="map-audio" checked={value === name}
          onChange={() => { setValue(name); writeMapCache(navigationAudioKey, name); }} />
      </label>)}
    </Card>
  </div>;
}
