import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/reusables/design";
import { calendarApi, eventHref, type CalendarEvent } from "./calendarApi";
import "./eventAnnouncement.css";

export const eventMapHref = (id: string, occurrence?: string | null) =>
  "/mapfeed?" + new URLSearchParams({ event: id, ...(occurrence ? { occurrence } : {}) });

function EventInformation({ icon, children }: { icon: string; children: React.ReactNode }) {
  return <div className="cl-event-info"><Icon n={icon} s={17} /><span>{children}</span></div>;
}

export function EventAnnouncement({ event, showActions = true }: { event: CalendarEvent; showActions?: boolean }) {
  const inactive = event.status === "canceled" || event.status === "ended";
  const privateVenue = event.access === "private" && event.joined !== true && event.can_manage !== true;
  const title = event.status === "canceled" ? "Canceled event" : event.status === "ended" ? "Event ended" :
    event.status === "live" ? "In progress" : event.is_rescheduled ? "Rescheduled" : privateVenue ? "Private event" : "Event";
  const start = new Date(event.starts_at);
  const end = new Date(event.ends_at);
  const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  const date = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
  const viewerZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const href = eventHref(event.id, event.occurrence_id);
  return <article className="cl-event-announcement" aria-label={event.title}>
    <header className="cl-event-banner" data-inactive={inactive}>
      <span className="cl-event-icon"><Icon n="event" s={20} /></span>
      <div><small>{title}</small><strong>{event.title}</strong></div>
    </header>
    <div className="cl-event-body">
      {Number.isFinite(+start) && Number.isFinite(+end) && <EventInformation icon="schedule">
        <time dateTime={event.starts_at}>{date.format(start)} · {clock.format(start)}–{clock.format(end)}</time>
        {event.time_zone && event.time_zone !== viewerZone && <small>{event.time_zone.replace(/_/g, " ")}</small>}
      </EventInformation>}
      {inactive ? <p>{event.status === "canceled" ? "The organizer canceled this event." : "This event has ended."}</p> :
        privateVenue ? <EventInformation icon="lock">Venue and meeting link available after joining</EventInformation> :
          event.venue && <EventInformation icon="place">{event.venue.label || event.venue.address}</EventInformation>}
      {!inactive && !privateVenue && event.conference && <EventInformation icon="videocam">Chatterloop Conference</EventInformation>}
      {showActions && <div className="cl-event-links">
        <Link className="cl-event-link cl-event-link--primary" to={href}>{!inactive && event.can_request ? "Request to join" : "View event"}</Link>
        {!inactive && !privateVenue && event.conference?.slug && <Link className="cl-event-link" to={`/conference/${encodeURIComponent(event.conference.slug)}`}>Conference</Link>}
        {!inactive && !privateVenue && event.venue && <Link className="cl-event-link" to={eventMapHref(event.id, event.occurrence_id)}>Map</Link>}
      </div>}
    </div>
  </article>;
}

export function EventAnnouncementStatus({ children }: { children: React.ReactNode }) {
  return <div role="status" className="cl-event-unavailable"><Icon n="event" s={18} />{children}</div>;
}

export function EventMessageCard({ content, renderNote }: {
  content: unknown;
  renderNote?: (note: string) => React.ReactNode;
}) {
  if (!content || typeof content !== "object" || !("event_id" in content) ||
      typeof content.event_id !== "string" || !content.event_id) {
    return <EventAnnouncementStatus>Event unavailable</EventAnnouncementStatus>;
  }
  const eventId = content.event_id;
  if ("event" in content) {
    const event = content.event as CalendarEvent | null;
    return event?.id === eventId && typeof event.title === "string"
      ? <><EventAnnouncement event={event} />{("shared_event" in content && content.shared_event === true &&
          "text" in content && typeof content.text === "string" && content.text.trim()) &&
          renderNote?.(content.text)}</>
      : <EventAnnouncementStatus>Event unavailable</EventAnnouncementStatus>;
  }
  return <LegacyEventMessageCard key={eventId} eventId={eventId} />;
}

function LegacyEventMessageCard({ eventId }: { eventId: string }) {
  const [event, setEvent] = useState<CalendarEvent | null>();
  useEffect(() => {
    const request = new AbortController();
    void calendarApi.detail(eventId, null, request.signal).then(
      (data) => { if (!request.signal.aborted) setEvent(data); },
      () => { if (!request.signal.aborted) setEvent(null); },
    );
    return () => request.abort();
  }, [eventId]);
  return event ? <EventAnnouncement event={event} /> : <EventAnnouncementStatus>
    {event === undefined ? "Loading event…" : "Event unavailable"}
  </EventAnnouncementStatus>;
}
