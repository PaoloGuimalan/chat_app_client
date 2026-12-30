import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Bookmark, MapPin, Search } from "lucide-react";
import { placeSearchGroups, PlaceSearchIcon } from "@/app/tabs/mapfeed/MapPlaces";
import { getItems, getItemSources } from "@/app/tabs/mapfeed/mapItems";
import { searchPlaces } from "@/app/tabs/mapfeed/mapNavigation";
import type { VenueChoice } from "./calendarApi";
import { Button, Dialog, Filters, Glyph, PickerFeedback, Row, SearchField } from "./calendarUi";
import { usePickerPage } from "./usePickerPage";

const PinMap = lazy(() => import("./PinMap"));
type Mode = "venue" | "search" | "saved" | "pin";
export function VenuePicker({ account, selected, onSelect, onClose }: {
  account: string; selected: VenueChoice | null; onSelect: (venue: VenueChoice | null) => void; onClose: () => void;
}) {
  const [mode, setMode] = useState<Mode>("venue");
  const titles: Record<Mode, string> = { venue: "Choose a venue", search: "Search Places", saved: "Saved Map Items", pin: "Pin on map" };
  return <Dialog title={titles[mode]} onClose={onClose} onBack={mode === "venue" ? undefined : () => setMode("venue")}>
    {mode === "venue" && <>
      <Row title="Search Places" detail="Find an establishment, landmark, or address." mark={<Glyph icon={Search} />} onClick={() => setMode("search")} />
      <Row title="Use a saved Map Item" detail="Select a Place or pin you already saved." mark={<Glyph icon={Bookmark} />} onClick={() => setMode("saved")} />
      <Row title="Pin on map" detail="Drop a pin at the meeting location." mark={<Glyph icon={MapPin} />} onClick={() => setMode("pin")} />
      {selected && <div><Button look="quiet" onClick={() => onSelect(null)}>Remove venue</Button></div>}
    </>}
    {mode === "search" && <PlaceResults onSelect={onSelect} />}
    {mode === "saved" && <SavedResults onSelect={onSelect} />}
    {mode === "pin" && <Suspense fallback={<p role="status">Loading venue map…</p>}>
      <PinMap account={account} venue={selected} onSelect={onSelect} />
    </Suspense>}
  </Dialog>;
}

const loadPlaces = async (query: string, _page: number, signal: AbortSignal) =>
  ({ results: await searchPlaces(query, signal), next: null });

function PlaceResults({ onSelect }: { onSelect: (venue: VenueChoice) => void }) {
  const [query, setQuery] = useState("");
  const matches = usePickerPage(loadPlaces, query.trim(), query.trim().length >= 2);
  const places = matches.results.filter((place) => place.place_id || place.place_token);
  return <>
    <SearchField label="Search places" value={query} onChange={setQuery} placeholder="Search for a place" />
    <div className="ev-pick-results">
      {placeSearchGroups(places).map(({ label, results }) => <section key={label}>
        <h3 className="ev-muted ev-result-heading">{label}</h3>
        {results.map((place) => <Row key={place.place_id || place.place_token} title={place.name}
          detail={place.address !== place.name ? place.address : undefined} mark={<PlaceSearchIcon place={place} />}
          onClick={() => onSelect({
            name: place.name, detail: place.address, latitude: place.latitude, longitude: place.longitude,
            input: place.place_id ? { place_id: place.place_id } : { place_token: place.place_token },
          })} />)}
      </section>)}
      {!matches.loading && !matches.error && !places.length && <p className="ev-muted">
        {query.trim().length >= 2 ? "No places found." : "Enter a place name or address."}
      </p>}
      <PickerFeedback {...matches} />
    </div>
  </>;
}

function SavedResults({ onSelect }: { onSelect: (venue: VenueChoice) => void }) {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("mine");
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [groupError, setGroupError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    setGroupError(false);
    void getItemSources(request.signal).then(({ results }) => {
      if (!request.signal.aborted) setGroups(results.map((item) => ({ id: item.entity_id, name: item.name })));
    }).catch(() => { if (!request.signal.aborted) setGroupError(true); });
    return () => request.abort();
  }, [attempt]);

  const loadSaved = useCallback((term: string, page: number, signal: AbortSignal) =>
    getItems({ ...(source === "mine" ? { scope: "mine" } : { entity_id: source }), q: term }, page, signal), [source]);
  const places = usePickerPage(loadSaved, query.trim(), true, source);

  return <>
    <SearchField label="Search saved Map Items" value={query} onChange={setQuery} />
    <Filters values={[["mine", "Your Places"], ...groups.map(({ id, name }) => [id, name] as const)]}
      label="Map Item source" current={source} select={setSource} />
    {groupError && <div><Button look="soft" onClick={() => setAttempt((prior) => prior + 1)}>Retry loading communities</Button></div>}
    <div className="ev-pick-results">
      {places.results.map((item) => <Row key={item.id} title={item.name} detail={item.address || item.description}
        mark={<Glyph icon={item.place_id ? Bookmark : MapPin} />} onClick={() => onSelect({
          name: item.name, detail: item.address || item.latitude.toFixed(5) + ", " + item.longitude.toFixed(5),
          latitude: item.latitude, longitude: item.longitude, input: { map_item_id: item.id },
        })} />)}
      {!places.loading && !places.error && !places.results.length && <p className="ev-muted">No saved Map Items found.</p>}
      <PickerFeedback {...places} />
    </div>
  </>;
}

