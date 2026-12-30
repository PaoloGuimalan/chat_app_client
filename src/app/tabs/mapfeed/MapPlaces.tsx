import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { FaMapLocationDot } from "react-icons/fa6";
import { GiPalmTree } from "react-icons/gi";
import { RiVerifiedBadgeFill } from "react-icons/ri";
import {
  MdAccountTree, MdCorporateFare, MdFlag, MdGridView, MdHolidayVillage, MdLocationCity,
  MdMarkunreadMailbox, MdPublic, MdSignpost, MdStorefront,
} from "react-icons/md";
import type { IconType } from "react-icons";
import { Avatar, Btn, Icon } from "@/reusables/design";
import { getPlaceBookmarks, type ItemIcon, type ItemSource } from "./mapItems";
import type { Place, PlaceType } from "./mapNavigation";
import "./mapItems.css";

export const placeMarkerKey = (place: Place) => `place:${place.place_id}`;

export function PlaceBadge({ verified = false }: { verified?: boolean }) {
  const label = verified ? "Verified place" : "Unverified place";
  return <span className="mf-place-badge" title={label} role="img" aria-label={label}>
    <RiVerifiedBadgeFill size={13} color={verified ? "var(--brand)" : "var(--text-3)"} />
  </span>;
}

export function PlaceBookmarkBadge() {
  return <span className="mf-place-badge mf-place-saved-badge" title="Saved in Your Places" role="img" aria-label="Saved in Your Places">
    <Icon n="bookmark" s={12} />
  </span>;
}

const placeGlyphs: Record<PlaceType, IconType> = {
  amenity: MdStorefront, building: MdCorporateFare, street: MdSignpost,
  suburb: MdHolidayVillage, district: MdGridView, postcode: MdMarkunreadMailbox,
  city: MdLocationCity, county: MdAccountTree, state: MdFlag, country: MdPublic,
  unknown: FaMapLocationDot,
};

const placeTypeLabels: Record<PlaceType, string> = {
  amenity: "Point of interest", building: "Building", street: "Street", suburb: "Suburb",
  district: "District", postcode: "Postcode", city: "City", county: "County",
  state: "State / province", country: "Country", unknown: "Unknown",
};

export function PinArt({ icon, size = 20 }: { icon?: ItemIcon; size?: number }) {
  const tintId = useId();
  if (!icon?.image_url) {
    if (icon?.glyph === "palm_tree") return <GiPalmTree size={size} aria-hidden="true" />;
    return <Icon n={icon?.glyph || "location_on"} s={size} />;
  }
  return <span className="mf-pin-art" style={{ width: size, height: size }}>
    <svg aria-hidden="true" width={0} height={0}>
      <filter id={tintId} colorInterpolationFilters="sRGB">
        <feFlood floodColor="currentColor" />
        <feComposite in2="SourceAlpha" operator="in" />
      </filter>
    </svg>
    <img src={icon.image_url} style={{ filter: `url("#${tintId}")` }} alt="" />
  </span>;
}

export function PlaceGlyph({ type = "unknown", size = 21, icon }: { type?: PlaceType; size?: number; icon?: ItemIcon | null }) {
  if (icon) return <PinArt icon={icon} size={size} />;
  const Glyph = Object.prototype.hasOwnProperty.call(placeGlyphs, type) ? placeGlyphs[type] : placeGlyphs.unknown;
  return <Glyph size={size} aria-hidden="true" />;
}

export function placeSearchGroups(places: Place[]) {
  const suggested = places.filter((place) => place.place_id);
  return [
    { label: "Suggested places", results: suggested },
    { label: suggested.length ? "More places" : "Places", results: places.filter((place) => !place.place_id) },
  ].filter(({ results }) => results.length > 0);
}

export function PlaceSearchIcon({ place }: { place: Place }) {
  const suggested = Boolean(place.place_id);
  return <span className={suggested ? "mf-choice-icon mf-place-search-icon" : "mf-choice-icon"}>
    {suggested || (place.type && place.type !== "unknown")
      ? <PlaceGlyph type={place.type} icon={place.personal_bookmark_icon} size={18} />
      : <Icon n="location_on" s={18} />}
    {suggested && <PlaceBadge verified={place.is_verified} />}
  </span>;
}

type MetadataField = { label: string; value: ReactNode };

export function MapDetailsMetadata({ summary, fields, footer }: {
  summary?: MetadataField; fields: readonly [MetadataField, MetadataField]; footer?: MetadataField;
}) {
  return <dl className="mf-place-metadata" data-summary={Boolean(summary)} data-footer={Boolean(footer)}>
    {summary && <div className="mf-metadata-summary"><dt>{summary.label}</dt><dd>{summary.value}</dd></div>}
    {fields.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    {footer && <div className="mf-metadata-footer"><dt>{footer.label}</dt><dd>{footer.value}</dd></div>}
  </dl>;
}

export function PlaceMetadata({ place, includeAddress }: { place: Place; includeAddress?: boolean }) {
  const type = place.type ?? "unknown";
  const address = includeAddress ? place.address.trim() : "";
  return <MapDetailsMetadata summary={address ? { label: "Address", value: address } : undefined} fields={[
    { label: "Place type", value: Object.prototype.hasOwnProperty.call(placeTypeLabels, type) ? placeTypeLabels[type] : placeTypeLabels.unknown },
    { label: "Verification", value: <span className="mf-place-verification" data-verified={place.is_verified === true}>
      <RiVerifiedBadgeFill size={16} aria-hidden="true" />{place.is_verified ? "Verified" : "Unverified"}
    </span> },
  ]} />;
}

function ConnectionAvatar({ person }: { person: ItemSource }) {
  return <span className="mf-place-connection-avatar">
    <Avatar id={person.entity_id} name={person.name} src={person.avatar_url} kind={person.type} size={16} />
  </span>;
}

const bookmarkCount = (count: number, source: "connections" | "realms") =>
  source === "connections" ? `${count} ${count === 1 ? "connection" : "connections"}` :
    `${count} ${count === 1 ? "community" : "communities"}`;

export function PlaceBookmarkDetails({ place, handle }: { place: Place; handle?: string }) {
  const groups = (["realms", "connections"] as const).flatMap((source) => {
    const bookmarks = source === "realms" ? place.realm_bookmarks : place.connection_bookmarks;
    return bookmarks?.people.length ? [{ source, bookmarks }] : [];
  });
  if (!place.is_saved_by_viewer && !groups.length) return null;
  const subjects = [
    ...(place.is_saved_by_viewer ? [{ key: "you", name: "You", people: [] }] : []),
    ...groups.map(({ source, bookmarks }) => ({
      key: source, people: bookmarks.people.slice(0, 3),
      name: bookmarks.count === 1 ? bookmarks.people[0].name : bookmarkCount(bookmarks.count, source),
    })),
  ];
  const lists = groups.filter(({ bookmarks }) => bookmarks.count > 1);
  const placeId = place.place_id;
  const listButtons = placeId && lists.map(({ source, bookmarks }) =>
    <BookmarkListButton key={source} placeId={placeId} name={place.name} count={bookmarks.count}
      source={source} handle={handle} label={lists.length === 1 ? "See all" : source === "realms" ? "See communities" : "See connections"} />);
  return <div className="mf-place-connection-details">
    <strong>Bookmarked by</strong>
    <div className="mf-place-connection-summary">
      <small>{subjects.map(({ key, name, people }, index) => <Fragment key={key}>
        {index > 0 && (index === subjects.length - 1 ? (subjects.length === 3 ? ", and " : " and ") : ", ")}
        <strong>{people.length > 0 && <span className="mf-place-connection-avatars" aria-hidden="true">
          {people.map((person) => <ConnectionAvatar key={person.entity_id} person={person} />)}
        </span>}{name}</strong>
      </Fragment>)}{subjects.length > 1 ? "." : ""}</small>
      {lists.length === 1 && listButtons}
    </div>
    {lists.length > 1 && <div className="mf-place-bookmark-actions">{listButtons}</div>}
  </div>;
}

function BookmarkListButton({ placeId, name, count, source, handle, label }: {
  placeId: string; name: string; count: number; source: "connections" | "realms"; handle?: string; label: string;
}) {
  const [showAll, setShowAll] = useState(false);
  return <>
    <button type="button" className="mf-place-see-all" aria-haspopup="dialog" onClick={() => setShowAll(true)}>
      {label} <Icon n="chevron_right" s={16} />
    </button>
    {showAll && <PlaceBookmarksDialog placeId={placeId} name={name}
      source={source} handle={handle} initialCount={count} onClose={() => setShowAll(false)} />}
  </>;
}

function PlaceBookmarksDialog({ placeId, name, initialCount, source, handle, onClose }: {
  placeId: string; name: string; initialCount: number; source: "connections" | "realms"; handle?: string; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const subtitleId = useId();
  const [count, setCount] = useState(initialCount);
  const [people, setPeople] = useState<ItemSource[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError(false);
    void getPlaceBookmarks(placeId, page, abort.signal, source, handle).then((response) => {
      if (abort.signal.aborted) return;
      setCount(response.count);
      setMore(Boolean(response.next));
      setPeople((previous) => page === 1 ? response.results : Array.from(
        new Map([...previous, ...response.results].map((person) => [person.entity_id, person])).values(),
      ));
    }).catch(() => {
      if (!abort.signal.aborted) setError(true);
    }).finally(() => {
      if (!abort.signal.aborted) setLoading(false);
    });
    return () => abort.abort();
  }, [placeId, page, retry, source, handle]);

  function dismiss() {
    dialog.current?.close();
    onClose();
  }

  return <dialog className="mf-place-bookmarks-dialog" ref={dialog} aria-labelledby={titleId} aria-describedby={subtitleId}
    onCancel={(event) => { event.preventDefault(); dismiss(); }}>
    <header>
      <div><h2 id={titleId}>Bookmarked by</h2>
        <small id={subtitleId}>{name} · {bookmarkCount(count, source)}</small></div>
      <button type="button" className="mf-mini" aria-label={source === "connections" ? "Close connections" : "Close bookmarks"} onClick={dismiss}><Icon n="close" s={18} /></button>
    </header>
    <div className="mf-place-bookmarks-scroll">
      <ul>
        {people.map((person) => <li key={person.entity_id}>
          <Avatar id={person.entity_id} name={person.name} src={person.avatar_url} kind={person.type} size={28} />
          <strong>{person.name}</strong>
        </li>)}
      </ul>
      {loading && <p role="status">Loading bookmarks…</p>}
      {error && <div className="mf-place-bookmarks-status">
        <p role="alert">Couldn’t load bookmarks.</p>
        <Btn type="button" variant="outline" onClick={() => setRetry((value) => value + 1)}>Try again</Btn>
      </div>}
      {!loading && !error && !people.length && <p>No shared bookmarks here.</p>}
      {!loading && !error && more && <Btn type="button" variant="outline" onClick={() => setPage((value) => value + 1)}>Load more</Btn>}
    </div>
  </dialog>;
}

export function PlacePin({ place, selected, onClick }: { place: Place; selected: boolean; onClick: () => void }) {
  const person = place.realm_bookmarks?.people[0] ?? place.connection_bookmarks?.people[0];
  const count = (place.realm_bookmarks?.count ?? 0) + (place.connection_bookmarks?.count ?? 0);
  const label = [place.name, place.is_saved_by_viewer && "saved in Your Places",
    person && `bookmarked by ${person.name}${count > 1 ? ` and ${count - 1} more` : ""}`].filter(Boolean).join(", ");
  return <button type="button" className="mf-place-pin" data-item={placeMarkerKey(place)} title={place.name}
    aria-label={label} aria-pressed={selected} hidden onClick={onClick}>
    <PlaceGlyph type={place.type} icon={place.personal_bookmark_icon ?? place.realm_bookmark_icon} />
    {place.is_saved_by_viewer && <PlaceBookmarkBadge />}
    <PlaceBadge verified={place.is_verified} />
    {person?.realm_type === "community" && <span className="mf-item-kind" title="Community" aria-hidden="true">
      <Icon n="groups" s={15} />
    </span>}
    {person && <span className="mf-place-connections" aria-hidden="true">
      <ConnectionAvatar person={person} />
      {count > 1 && <span className="mf-place-connection-count">+{count - 1}</span>}
    </span>}
  </button>;
}
