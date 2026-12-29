import { Link } from "react-router-dom";
import { Avatar, Icon } from "@/reusables/design";
import { eventHref } from "@/app/calendar/calendarApi";
import { eventMapHref } from "@/app/calendar/EventAnnouncement";
import type { EventMapPin } from "./mapItems";
import "@/app/calendar/eventAnnouncement.css";

export function EventPin({ pin, selected, onClick }: { pin: EventMapPin; selected?: boolean; onClick: () => void }) {
  const label = pin.events.length > 1 ? `${pin.events.length} events at this place` : pin.events[0]?.title ?? "Event";
  return <button type="button" data-event-pin={pin.id} className="mf-event-pin" aria-label={label}
    title={label} hidden data-selected={selected} onClick={onClick} style={{ "--event-pin-opacity": selected ? 1 : pin.opacity } as React.CSSProperties}>
    <Icon n="event" s={19} />
    <span className="mf-event-pin-badge"><Icon n={pin.marker_badge === "play" ? "play_arrow" : "schedule"} s={12} /></span>
    <span className="mf-event-pin-host"><Avatar name={pin.host.name} id={pin.host.entity_id}
      src={pin.host.profile} kind={pin.host.type === "user" ? "user" : "realm"} size={17} /></span>
  </button>;
}

export function EventPlacePanel({ pin, onClose, onPlace, onDirections, panelRef }: {
  pin: EventMapPin; onClose: () => void; onPlace?: () => void; onDirections?: () => void; panelRef: React.Ref<HTMLElement>;
}) {
  const first = pin.events[0];
  if (!first) return null;
  const multiple = pin.events.length > 1;
  const startLabel = (value: string) => new Date(value).toLocaleString(undefined, {
    weekday: "short", hour: "numeric", minute: "2-digit",
  });
  return <section ref={panelRef} className="mf-details mf-event-panel mf-surface" aria-label={multiple ? "Events at this Place" : first.title}>
    <div className="mf-sheet-handle" aria-hidden="true" />
    <header><span className="mf-choice-icon mf-event-detail-icon"><Icon n="event" s={20} /></span><div><h2>{multiple ? "Events at this Place" : first.title}</h2>
      <small>{first.venue?.label || first.venue?.address}</small></div>
      <button type="button" className="mf-mini" onClick={onClose} aria-label="Close events"><Icon n="close" s={18} /></button>
    </header>
    {multiple ? <div className="mf-event-panel-list">
      {pin.events.map((event) => <Link key={`${event.id}:${event.occurrence_id}`} to={eventHref(event.id, event.occurrence_id)}
        state={{ calendarReturn: eventMapHref(event.id, event.occurrence_id) }}>
        <Icon n={event.status === "live" ? "play_arrow" : "event"} s={19} /><span><strong>{event.title}</strong>
          <small>{event.status === "live" ? "In progress" : startLabel(event.starts_at)} · {event.host.name}</small></span>
        <Icon n="chevron_right" s={17} />
      </Link>)}
    </div> : <div className="mf-event-status">
      <Icon n={first.status === "live" ? "play_arrow" : "schedule"} s={16} />
      <span>{first.status === "live" ? "In progress" : startLabel(first.starts_at)}<small>{first.host.name}</small></span>
    </div>}
    <div className="mf-item-actions">
      {onDirections && <button type="button" className="cl-event-link cl-event-link--primary" onClick={onDirections}>Directions</button>}
      {!multiple && <Link className={"cl-event-link" + (!onDirections ? " cl-event-link--primary" : "")} to={eventHref(first.id, first.occurrence_id)}
        state={{ calendarReturn: eventMapHref(first.id, first.occurrence_id) }}>View event</Link>}
      {onPlace && <button type="button" className="cl-event-link" onClick={onPlace}>View Place</button>}
    </div>
  </section>;
}
