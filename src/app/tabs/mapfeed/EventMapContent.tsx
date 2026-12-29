import { Link } from "react-router-dom";
import { Avatar, Icon } from "@/reusables/design";
import { eventHref } from "@/app/calendar/calendarApi";
import type { EventMapPin } from "./mapItems";
import "@/app/calendar/eventAnnouncement.css";

export function EventPin({ pin, onClick }: { pin: EventMapPin; onClick: () => void }) {
  const label = pin.events.length > 1 ? `${pin.events.length} events at this place` : pin.events[0]?.title ?? "Event";
  return <button type="button" data-event-pin={pin.id} className="mf-event-pin" aria-label={label}
    title={label} hidden onClick={onClick} style={{ "--event-pin-opacity": pin.opacity } as React.CSSProperties}>
    <Icon n="event" s={19} />
    <span className="mf-event-pin-badge"><Icon n={pin.marker_badge === "play" ? "play_arrow" : "schedule"} s={12} /></span>
    <span className="mf-event-pin-host"><Avatar name={pin.host.name} id={pin.host.entity_id}
      src={pin.host.profile} kind={pin.host.type === "user" ? "user" : "realm"} size={17} /></span>
  </button>;
}

export function EventPlacePanel({ pin, onClose, onPlace, panelRef }: {
  pin: EventMapPin; onClose: () => void; onPlace?: () => void; panelRef: React.Ref<HTMLElement>;
}) {
  const first = pin.events[0];
  if (!first) return null;
  const multiple = pin.events.length > 1;
  const startLabel = (value: string) => new Date(value).toLocaleString(undefined, {
    weekday: "short", hour: "numeric", minute: "2-digit",
  });
  return <section ref={panelRef} className="mf-event-panel mf-surface" aria-label={multiple ? "Events at this Place" : first.title}>
    <header><div><h2>{multiple ? "Events at this Place" : first.title}</h2>
      <small>{first.venue?.label || first.venue?.address}</small></div>
      <button type="button" className="mf-event-panel-close" onClick={onClose} aria-label="Close events"><Icon n="close" s={19} /></button>
    </header>
    {multiple ? <div className="mf-event-panel-list">
      {pin.events.map((event) => <Link key={`${event.id}:${event.occurrence_id}`} to={eventHref(event.id, event.occurrence_id)}>
        <Icon n={event.status === "live" ? "play_arrow" : "event"} s={19} /><span><strong>{event.title}</strong>
          <small>{event.status === "live" ? "In progress" : startLabel(event.starts_at)} · {event.host.name}</small></span>
        <Icon n="chevron_right" s={17} />
      </Link>)}
    </div> : <><small className="mf-event-status"><Icon n={first.status === "live" ? "play_arrow" : "schedule"} s={14} />
      {first.status === "live" ? "In progress" : startLabel(first.starts_at)}</small>
      <Link className="cl-event-link cl-event-link--primary" to={eventHref(first.id, first.occurrence_id)}>View event</Link></>}
    {onPlace && <button type="button" className="cl-event-link" onClick={onPlace}>View Place</button>}
  </section>;
}
