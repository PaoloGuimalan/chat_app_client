import { FaMapLocationDot } from "react-icons/fa6";
import { RiVerifiedBadgeFill } from "react-icons/ri";
import {
  MdAccountTree, MdCorporateFare, MdFlag, MdGridView, MdHolidayVillage, MdLocationCity,
  MdMarkunreadMailbox, MdPublic, MdSignpost, MdStorefront,
} from "react-icons/md";
import type { IconType } from "react-icons";
import { Avatar, Btn, Icon } from "@/reusables/design";
import { getPlaceBookmarks, type ItemSource } from "./mapItems";
import type { Place, PlaceType } from "./mapNavigation";

export const placeMarkerKey = (place: Place) => `place:${place.place_id}`;

export function PlaceBadge({ verified = false }: { verified?: boolean }) {
  const label = verified ? "Verified place" : "Unverified place";
  return <span className="mf-place-badge" title={label} role="img" aria-label={label}>
    <RiVerifiedBadgeFill size={13} color={verified ? "var(--brand)" : "var(--text-3)"} />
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

export function PlaceGlyph({ type = "unknown", size = 21 }: { type?: PlaceType; size?: number }) {
  const Glyph = Object.prototype.hasOwnProperty.call(placeGlyphs, type) ? placeGlyphs[type] : placeGlyphs.unknown;
  return <Glyph size={size} aria-hidden="true" />;
}

export function PlaceMetadata({ place }: { place: Place }) {
  const type = place.type ?? "unknown";
  return <dl className="mf-place-metadata">
    <div>
      <dt>Place type</dt>
      <dd>{Object.prototype.hasOwnProperty.call(placeTypeLabels, type) ? placeTypeLabels[type] : placeTypeLabels.unknown}</dd>
    </div>
    <div>
      <dt>Verification</dt>
      <dd className="mf-place-verification" data-verified={place.is_verified === true}>
        <RiVerifiedBadgeFill size={16} aria-hidden="true" />
        {place.is_verified ? "Verified" : "Unverified"}
      </dd>
    </div>
  </dl>;
}

function ConnectionAvatar({ person }: { person: ItemSource }) {
  return <span className="mf-place-connection-avatar">
    <Avatar id={person.entity_id} name={person.name} src={person.avatar_url} kind={person.type} size={16} />
  </span>;
}

const connectionCount = (count: number) => `${count} ${count === 1 ? "connection" : "connections"}`;

export function PlaceConnectionDetails({ place }: { place: Place }) {
  const [showAll, setShowAll] = useState(false);
  const bookmarks = place.connection_bookmarks;
  if (!bookmarks?.people.length) return null;
  return <div className="mf-place-connection-details">
    <strong>Bookmarked by connections</strong>
    <div className="mf-place-connection-summary">
      <span className="mf-place-connection-avatars" aria-hidden="true">
        {bookmarks.people.map((person) => <ConnectionAvatar key={person.entity_id} person={person} />)}
      </span>
      <small>{bookmarks.count === 1 ? bookmarks.people[0].name : connectionCount(bookmarks.count)}</small>
      {bookmarks.count > 1 && place.place_id && <button type="button" className="mf-place-see-all"
        aria-haspopup="dialog" onClick={() => setShowAll(true)}>See all <Icon n="chevron_right" s={16} /></button>}
    </div>
    {showAll && place.place_id && <PlaceBookmarksDialog placeId={place.place_id} name={place.name}
      initialCount={bookmarks.count} onClose={() => setShowAll(false)} />}
  </div>;
}

function PlaceBookmarksDialog({ placeId, name, initialCount, onClose }: {
  placeId: string; name: string; initialCount: number; onClose: () => void;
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
    void getPlaceBookmarks(placeId, page, abort.signal).then((response) => {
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
  }, [placeId, page, retry]);

  function dismiss() {
    dialog.current?.close();
    onClose();
  }

  return <dialog className="mf-place-bookmarks-dialog" ref={dialog} aria-labelledby={titleId} aria-describedby={subtitleId}
    onCancel={(event) => { event.preventDefault(); dismiss(); }}>
    <header>
      <div><h2 id={titleId}>Bookmarked by connections</h2><small id={subtitleId}>{name} · {connectionCount(count)}</small></div>
      <button type="button" className="mf-mini" aria-label="Close connections" onClick={dismiss}><Icon n="close" s={18} /></button>
    </header>
    <div className="mf-place-bookmarks-scroll">
      <ul>
        {people.map((person) => <li key={person.entity_id}>
          <Avatar id={person.entity_id} name={person.name} src={person.avatar_url} kind={person.type} size={28} />
          <strong>{person.name}</strong>
        </li>)}
      </ul>
      {loading && <p role="status">Loading connections…</p>}
      {error && <div className="mf-place-bookmarks-status">
        <p role="alert">Couldn’t load connections.</p>
        <Btn type="button" variant="outline" onClick={() => setRetry((value) => value + 1)}>Try again</Btn>
      </div>}
      {!loading && !error && !people.length && <p>No connections have shared a bookmark here.</p>}
      {!loading && !error && more && <Btn type="button" variant="outline" onClick={() => setPage((value) => value + 1)}>Load more</Btn>}
    </div>
  </dialog>;
}

export function PlacePin({ place, selected, onClick }: { place: Place; selected: boolean; onClick: () => void }) {
  const bookmarks = place.connection_bookmarks;
  const person = bookmarks?.people[0];
  const count = bookmarks?.count ?? 0;
  const label = count ? `${place.name}, bookmarked by ${count} ${count === 1 ? "connection" : "connections"}` : place.name;
  return <button type="button" className="mf-place-pin" data-item={placeMarkerKey(place)} title={place.name}
    aria-label={label} aria-pressed={selected} hidden onClick={onClick}>
    <PlaceGlyph type={place.type} />
    <PlaceBadge verified={place.is_verified} />
    {person && <span className="mf-place-connections" aria-hidden="true">
      <ConnectionAvatar person={person} />
      {count > 1 && <span className="mf-place-connection-count">+{count - 1}</span>}
    </span>}
  </button>;
}

import { useEffect, useId, useRef, useState } from "react";
