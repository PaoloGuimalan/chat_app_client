import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Avatar, Btn, Icon, PageFlag } from "@/reusables/design";
import { ContributionName } from "@/app/reusables/ContributionAuthor";
import { Link } from "react-router-dom";
import {
  audienceLabel, deleteMapItem, getItemIcons, getItemSources, getItems, itemError, itemPriorities, priorityLabel, saveMapItem,
  type Audience, type ItemIcon, type ItemPriority, type ItemSource, type MapItem,
} from "./mapItems";
import type { Place } from "./mapNavigation";
import { PinArt, PlaceBadge } from "./MapPlaces";

export function SourceAvatar({ source, size = 22 }: { source: ItemSource; size?: number }) {
  return <span className="mf-item-avatar"><Avatar id={source.handle || source.entity_id}
    name={source.name} src={source.avatar_url} kind={source.type} size={size} /></span>;
}

export function SourceName({ source, label }: { source: ItemSource; label?: string }) {
  return <span className="mf-source-name"><ContributionName label={label ?? source.name} entity={{
    id: source.entity_id,
    type: source.type,
    details: {
      id: source.entity_id, profile: source.avatar_url ?? "", is_active: true, type: source.realm_type,
      is_badged: source.is_verified, is_verified: source.is_verified,
    },
  }} /></span>;
}

export function ItemPin({ item, selected, onClick }: { item: MapItem; selected: boolean; onClick: () => void }) {
  const showOwnerAvatar = item.source.type === "realm" ||
    (item.source.type === "user" && item.audience === "connections" && !item.can_edit);
  const realmType = item.source.type === "realm" ? item.source.realm_type : null;
  const realmLabel = realmType === "community" ? "Community" : realmType === "page" ? "Page" : null;
  const label = realmLabel ? `${item.name} · ${realmLabel}` : item.name;
  return <button type="button" className="mf-item-pin" data-item={item.id} aria-label={label} title={label}
    aria-pressed={selected} hidden onClick={onClick}>
    <span className="mf-item-pin-art"><PinArt icon={item.icon} /></span>
    {item.place && <PlaceBadge verified={item.place.is_verified} />}
    {realmLabel && <span className="mf-item-kind" aria-hidden="true">
      {realmType === "community" ? <Icon n="groups" s={15} /> : <PageFlag realmType={realmType} size={13} />}
    </span>}
    {showOwnerAvatar && <SourceAvatar key={item.source.entity_id} source={item.source} size={17} />}
  </button>;
}

export function ItemDetails({ item, hideSource = false }: { item: MapItem; hideSource?: boolean }) {
  const identity = <><SourceAvatar source={item.source} /><SourceName source={item.source} /></>;
  return <>
    {!hideSource && (item.source.type === "realm" && item.source.map_path ?
      <Link className="mf-item-source-link" to={item.source.map_path}>
        {identity}<Icon n="chevron_right" s={17} />
      </Link> : !item.can_edit && <div className="mf-item-source-link">{identity}</div>)}
    {item.description && <p className="mf-item-description">{item.description}</p>}
  </>;
}

function Skeleton() {
  return <div role="status" aria-label="Loading">{[0, 1, 2].map((row) =>
    <div className="mf-place-skeleton" key={row}><i /><span><i /><i /></span></div>)}</div>;
}

export function MapItemsPanel({ handle, source, panelRef, revision, selected, onSelect, onClose, onAddPin }: {
  handle?: string; source: ItemSource | null; panelRef: RefObject<HTMLElement>; revision: number;
  selected?: string; onSelect: (item: MapItem) => void; onClose: () => void; onAddPin: () => void;
}) {
  const [group, setGroup] = useState("mine");
  const [sources, setSources] = useState<ItemSource[]>([]);
  const [activeSource, setActiveSource] = useState<ItemSource>();
  const [sourceError, setSourceError] = useState(false);
  const [sourceRetry, setSourceRetry] = useState(0);
  const [showGroups, setShowGroups] = useState(false);
  const [results, setResults] = useState<MapItem[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const groupControl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const abort = new AbortController();
    setSourceError(false);
    void getItemSources(abort.signal).then(({ results, personal }) => {
      if (!abort.signal.aborted) { setSources(results); setActiveSource(personal); }
    }).catch(() => { if (!abort.signal.aborted) setSourceError(true); });
    return () => abort.abort();
  }, [handle, sourceRetry]);
  useEffect(() => {
    if (!showGroups) return;
    const close = (event: PointerEvent) => {
      if (!groupControl.current?.contains(event.target as Node)) setShowGroups(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [showGroups]);
  useEffect(() => {
    const abort = new AbortController();
    const params: Record<string, string> = handle ? { handle } : group === "mine" || group === "shared"
      ? { scope: group } : { entity_id: group };
    setLoading(true); setError("");
    if (page === 1) setResults([]);
    void getItems(params, page, abort.signal).then((data) => {
      if (!abort.signal.aborted) {
        setResults((previous) => page === 1 ? data.results : [...previous, ...data.results]);
        setMore(Boolean(data.next));
      }
    }).catch((reason) => {
      if (!abort.signal.aborted) setError(itemError(reason, "Couldn’t load places."));
    }).finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [handle, group, page, revision, retry]);

  function select(value: string) {
    setShowGroups(false);
    if (value !== group) { setGroup(value); setPage(1); setMore(false); }
  }
  const scopedIdentity = source ?? sources.find((item) => item.handle === handle);
  const chosenIdentity = sources.find((item) => item.entity_id === group);
  const title = group === "mine" ? "Your Places" : group === "shared" ? "Shared with you" : "Joined communities";
  const canCreate = Boolean(handle && [activeSource, ...sources].some((item) => item?.handle === handle && item?.can_create));

  return <section className="mf-details mf-surface mf-items-list" ref={panelRef} aria-label="Map Items">
    <div className="mf-sheet-handle" />
    <header>{handle && scopedIdentity ? <SourceAvatar source={scopedIdentity} size={36} /> :
      <span className="mf-choice-icon"><Icon n={handle ? "map" : "bookmark"} s={20} /></span>}
      <div><h2>{handle ? scopedIdentity ? <SourceName source={scopedIdentity} /> : handle : "Map Items"}</h2>
      {handle ? <small>{scopedIdentity?.realm_type === "community" ? "Community map" : "Map"} · @{handle}</small> :
        <div ref={groupControl} className="mf-group" onKeyDown={(event) => {
        if (event.key === "Escape") setShowGroups(false);
      }}>
        <button className="mf-group-toggle" type="button" aria-expanded={showGroups}
          onClick={() => setShowGroups(!showGroups)}>
          {chosenIdentity ? <><SourceAvatar source={chosenIdentity} size={17} /><SourceName source={chosenIdentity} /></>
            : <span>{title}</span>}
          <Icon n="keyboard_arrow_down" s={16} />
        </button>
        {showGroups && <div className="mf-group-menu mf-surface" aria-label="Map Item sources">
          <button type="button" aria-pressed={group === "mine"} onClick={() => select("mine")}>
            <Icon n="person" s={17} /><span>Your Places</span>
          </button>
          <button type="button" aria-pressed={group === "shared"} onClick={() => select("shared")}><Icon n="group" s={17} /><span>Shared with you</span></button>
          {sources.length > 0 && <small>Joined communities</small>}
          {sources.map((value) => <button type="button" key={value.entity_id} aria-pressed={group === value.entity_id}
            onClick={() => select(value.entity_id)}><SourceAvatar source={value} /><SourceName source={value} /></button>)}
          {sourceError && <button type="button" onClick={() => setSourceRetry((value) => value + 1)}>Retry loading communities</button>}
        </div>}
      </div>}
    </div><button type="button" className="mf-mini" aria-label="Close Map Items" onClick={onClose}><Icon n="close" s={18} /></button></header>
    <div className="mf-pills"><span className="mf-pill" aria-pressed="true">Places</span>
      <button type="button" className="mf-pill" disabled>Routes</button></div>
    <div className="mf-item-rows">
      {results.map((item) => <button type="button" className="mf-item-row" aria-pressed={selected === item.id}
        key={item.id} onClick={() => onSelect(item)}>
        <span className="mf-choice-icon"><PinArt icon={item.icon} /></span><span><strong>{item.name}</strong>
          <small>{item.address || item.description || <SourceName source={item.source} />}</small></span><Icon n="chevron_right" s={17} />
      </button>)}
      {loading && <Skeleton />}
      {error && <><p role="alert">{error}</p><Btn type="button" variant="outline" onClick={() => setRetry((value) => value + 1)}>Try again</Btn></>}
      {!loading && !error && results.length === 0 && <p className="mf-item-empty">No places here yet.</p>}
      {!loading && !error && more && <Btn type="button" variant="outline" block onClick={() => setPage((value) => value + 1)}>Load more</Btn>}
    </div>
    {canCreate && <Btn type="button" variant="soft" iconL="add_location" onClick={onAddPin}>Add pin</Btn>}
  </section>;
}

function SaveTarget({ personal, sources, source, locked, busy, onChange }: {
  personal?: ItemSource; sources: ItemSource[]; source?: ItemSource; locked: boolean;
  busy: boolean; onChange: (id: string) => void;
}) {
  const target = source ?? (personal?.can_create ? personal : undefined);
  const label = target?.type === "user" ? "Your map" : undefined;
  const options = [...(personal?.can_create ? [personal] : []), ...sources];
  const selection = <>
    {target ? <SourceAvatar source={target} size={32} /> : <span className="mf-choice-icon"><Icon n="map" s={18} /></span>}
    <span className="mf-target-label"><small>Save to</small>
      {target ? <SourceName source={target} label={label} /> : "Choose a map"}</span>
  </>;
  if (locked) return <div className="mf-item-target">{selection}</div>;

  return <SavePicker label="Save to" selection={selection} disabled={busy} value={target?.entity_id}
    options={options.map((item) => ({
      value: item.entity_id, leading: <SourceAvatar source={item} />,
      title: <SourceName source={item} label={item.type === "user" ? "Your map" : undefined} />,
      detail: item.realm_type === "page" ? "Page map" : item.realm_type === "community" ? "Community map" : "Personal map",
    }))}
    onChange={(id) => onChange(id === personal?.entity_id ? "" : id)} />;
}

function SavePicker<T extends string>({ label, selection, disabled, value, options, onChange }: {
  label: string; selection: ReactNode; disabled: boolean; value?: T; onChange: (value: T) => void;
  options: { value: T; title: ReactNode; detail: string; leading?: ReactNode; disabled?: boolean }[];
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const id = useId();
  const root = open ? trigger.current?.closest<HTMLElement>(".mf-root") : null;

  useLayoutEffect(() => {
    const menu = popup.current;
    const button = trigger.current;
    if (!root || !menu || !button) return;
    const map = root.getBoundingClientRect();
    const anchor = button.getBoundingClientRect();
    const margin = 8;
    const gap = 5;
    const below = map.bottom - anchor.bottom - gap - margin;
    const above = anchor.top - map.top - gap - margin;
    const width = Math.min(anchor.width, map.width - margin * 2);
    menu.style.width = width + "px";
    menu.style.left = Math.max(margin, Math.min(anchor.left - map.left, map.width - width - margin)) + "px";
    const opensAbove = menu.scrollHeight > below && above > below;
    menu.style.maxHeight = Math.max(0, Math.min(270, opensAbove ? above : below)) + "px";
    if (opensAbove) menu.style.bottom = map.bottom - anchor.top + gap + "px";
    else menu.style.top = anchor.bottom - map.top + gap + "px";
    (menu.querySelector<HTMLButtonElement>("[aria-pressed=true]:enabled") ??
      menu.querySelector<HTMLButtonElement>("button:enabled"))?.focus({ preventScroll: true });

    const handlePointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu.contains(target) && !button.contains(target)) setOpen(false);
    };
    const close = () => setOpen(false);
    const handleScroll = (event: Event) => {
      if (!menu.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [root]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  return <>
    <button ref={trigger} className="mf-item-target" type="button" disabled={disabled || !options.length}
      aria-label={label} aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => setOpen(!open)}>{selection}<Icon n="keyboard_arrow_down" s={17} /></button>
    {root && createPortal(<div id={id} ref={popup} className="mf-save-picker-menu mf-popover mf-surface"
      role="group" aria-label={label} onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          close();
        }
      }}>
      {options.map((option) => <button key={option.value} className="mf-choice" type="button"
        disabled={option.disabled || disabled} aria-pressed={option.value === value}
        onClick={() => { onChange(option.value); close(); }}>
        {option.leading}<span className="mf-choice-copy"><strong>{option.title}</strong><small>{option.detail}</small></span>
        {option.value === value && <Icon n="check_circle" s={17} />}
      </button>)}
    </div>, root)}
  </>;
}

const priorityDetails: Record<ItemPriority, string> = {
  main: "Visible at any zoom, with an edge marker when off-screen.",
  high: "Visible at any zoom while in view, for everyone in its audience.",
  scheduled: "Coming soon.",
  low: "Visible only when zoomed in and the item is in view.",
};
const ownMapLowPriorityDetail = "Any zoom for you while in view. If shared with Connections, they need to zoom in.";
const audienceIcon = { private: "lock_outline", connections: "people_outline", members: "groups" };

export function SavePlacePanel({ place, existing, handle, panelRef, onClose, onSaved, onDeleted }: {
  place: Place; existing?: MapItem; handle?: string; panelRef: RefObject<HTMLElement>;
  onClose: () => void; onSaved: (item: MapItem) => void; onDeleted: (item: MapItem) => void;
}) {
  const uuid = useRef<string>();
  const [sources, setSources] = useState<ItemSource[]>([]);
  const [personal, setPersonal] = useState<ItemSource>();
  const [icons, setIcons] = useState<ItemIcon[]>([]);
  const [owner, setOwner] = useState(existing?.source.entity_id ?? "");
  const [name, setName] = useState(existing?.name ?? (place.dropped ? "" : place.name.slice(0, 120)));
  const [description, setDescription] = useState(existing?.description ?? "");
  const [icon, setIcon] = useState(existing?.icon_key ?? "pin");
  const linked = Boolean(place.place_id || place.place_token);
  const [audience, setAudience] = useState<Audience>(existing?.audience ?? "private");
  const [priority, setPriority] = useState<ItemPriority>(existing?.priority ?? "low");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setError("");
    void Promise.all([getItemSources(abort.signal), getItemIcons(abort.signal)]).then(([data, choices]) => {
      if (abort.signal.aborted) return;
      setSources(data.results.filter((source) => source.can_create)); setPersonal(data.personal); setIcons(choices);
      if (!existing) {
        const scoped = data.results.find((source) => source.handle === handle && source.can_create);
        if (scoped) { setOwner(scoped.entity_id); setAudience("members"); }
        if (!choices.some((choice) => choice.key === "pin") && choices.length) setIcon(choices[0].key);
      }
      setReady(true);
    }).catch((reason) => {
      if (!abort.signal.aborted) setError(itemError(reason, "Couldn’t load save options."));
    });
    return () => abort.abort();
  }, [existing, handle, retry]);
  const source = existing?.source ?? sources.find((value) => value.entity_id === owner);
  const target = source ?? personal;
  const realm = target?.type === "realm";
  const community = target?.realm_type === "community";
  const page = target?.realm_type === "page";
  const allowedPriority = realm && priority === "main" ? "high" : priority;
  const choices: Audience[] = community
    ? (existing || target?.can_save_private ? ["members", "private"] : ["members"])
    : ["private", "connections"];
  const canSave = !busy && Boolean(name.trim()) && Boolean(existing || source?.can_create || personal?.can_create) &&
    (Boolean(existing) || icons.some((choice) => choice.key === icon));
  const saveLabel = place.dropped ? "Save place" : "Save Map Item";
  const title = existing ? "Edit place" : saveLabel;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setBusy(true); setError("");
    uuid.current ??= globalThis.crypto?.randomUUID?.();
    try {
      const item = await saveMapItem({ id: uuid.current, entity_id: owner || undefined, name: name.trim(), description: description.trim(),
        address: existing?.address ?? (place.dropped ? "" : place.address.slice(0, 500)), latitude: place.latitude, longitude: place.longitude,
        ...(!existing ? { place_id: place.place_id ?? undefined, place_token: place.place_token } : {}),
        icon_key: icon, audience, priority: allowedPriority, use_custom_place_icon: linked ? true : undefined }, existing);
      onSaved(item);
    } catch (reason) {
      setError(itemError(reason, "Couldn’t save this place."));
    } finally { setBusy(false); }
  }

  return <section className="mf-details mf-surface mf-save-place" ref={panelRef} aria-label={title}>
    <div className="mf-sheet-handle" />
    <header><div><h2>{title}</h2>
      <small>{place.dropped ? "Dropped pin · " + place.address : place.address || place.name}</small></div>
      <button type="button" className="mf-mini" disabled={busy} aria-label="Close editor" onClick={onClose}><Icon n="close" s={18} /></button>
    </header>
    {!ready && (error ? <><p role="alert">{error}</p><Btn type="button" variant="outline" onClick={() => setRetry((value) => value + 1)}>Try again</Btn></> : <Skeleton />)}
    {ready && <form onSubmit={submit}>
      <SaveTarget personal={personal} sources={sources} source={source} locked={Boolean(existing)} busy={busy}
        onChange={(id) => {
          setOwner(id);
          setAudience(id ? "members" : "private");
          if (id && priority === "main") setPriority("high");
        }} />
      <label>Name<input value={name} maxLength={120} placeholder="Name this place" required
        onChange={(event) => setName(event.target.value)} disabled={busy} /></label>
      <label><span>Description <small className="mf-optional">Optional</small></span><textarea value={description} maxLength={1000} rows={2} placeholder="Add a note"
        onChange={(event) => setDescription(event.target.value)} disabled={busy} /></label>
      <fieldset><legend>Icon</legend><div className="mf-item-icons">
        {(existing && !icons.some((value) => value.key === existing.icon_key) ? [existing.icon, ...icons] : icons).map((value) =>
          <button key={value.key} type="button" aria-label={value.label} title={value.label} disabled={busy}
            aria-pressed={icon === value.key} onClick={() => setIcon(value.key)}><PinArt icon={value} /></button>)}
      </div></fieldset>
      <div className="mf-save-field"><span>Priority</span>
        <SavePicker label="Priority" disabled={busy} value={allowedPriority} onChange={setPriority}
          selection={<span className="mf-target-label">{priorityLabel(allowedPriority)}</span>}
          options={itemPriorities.filter((value) => !realm || value !== "main").map((value) =>
            ({ value, title: priorityLabel(value),
              detail: value === "low" && !community ? ownMapLowPriorityDetail : priorityDetails[value],
              disabled: value === "scheduled" }))} />
      </div>
      <div className="mf-save-field"><span>Audience</span>
        <SavePicker label="Audience" disabled={busy} value={audience} onChange={setAudience}
          selection={<><Icon n={audienceIcon[audience]} s={18} /><span className="mf-target-label">{audienceLabel(audience, Boolean(realm))}</span></>}
          options={choices.map((value) => ({
            value, title: audienceLabel(value, Boolean(realm)), leading: <Icon n={audienceIcon[value]} s={18} />,
            detail: value === "members" ? "Visible to members of this community." : value === "connections"
              ? (page ? "Visible to this page’s connections." : "Visible to your connections.") : page ? "Visible while using this page." : realm
                ? "Visible to community owners and admins." : "Only you can see this place.",
          }))} />
      </div>
      {error && <p role="alert">{error}</p>}
      <Btn type="submit" block disabled={!canSave}
        iconL="bookmark">{busy ? "Working…" : existing ? "Save changes" : saveLabel}</Btn>
      {existing && (confirmDelete ? <div className="mf-item-delete">
        <span>Delete this saved place?</span>
        <Btn type="button" variant="outline" disabled={busy} onClick={() => setConfirmDelete(false)}>Cancel</Btn>
        <Btn type="button" variant="outline" disabled={busy} onClick={async () => {
          setBusy(true); setError("");
          try { await deleteMapItem(existing); onDeleted(existing); }
          catch (reason) { setError(itemError(reason, "Couldn’t delete this place.")); }
          finally { setBusy(false); }
        }}>Delete</Btn>
      </div> : <button className="mf-item-delete-link" type="button" disabled={busy}
        onClick={() => setConfirmDelete(true)}>Delete place</button>)}
    </form>}
  </section>;
}
