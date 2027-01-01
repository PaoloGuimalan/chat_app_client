import { useState } from "react";
import { Card } from "@/reusables/design";
import { markerFocusTransitionKey, readMarkerFocusTransition, writeMapCache } from "../../mapfeed/mapNavigation";
import { MapSettingSwitch } from "./MapThemes";

export default function MapAnimations() {
  const [enabled, setEnabled] = useState(readMarkerFocusTransition);
  return <div className="tw-flex tw-w-full tw-flex-col tw-gap-4 tw-text-left">
    <h2 className="tw-m-0 tw-text-[16px] tw-font-semibold">Animations</h2>
    <Card pad={12}>
      <MapSettingSwitch
        label="Marker focus transition"
        description="Zoom out, glide, and zoom back in when switching to a marker outside the current view. Turn off to use the standard transition."
        checked={enabled}
        onChange={() => {
          writeMapCache(markerFocusTransitionKey, !enabled);
          setEnabled(!enabled);
        }}
      />
    </Card>
  </div>;
}
