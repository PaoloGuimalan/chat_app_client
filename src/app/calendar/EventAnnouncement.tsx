import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/reusables/design";
import { calendarApi, eventHref, type CalendarEvent } from "./calendarApi";
import "./eventAnnouncement.css";

export const eventMapHref = (id: string, occurrence?: string | null) =>
  "/mapfeed?" + new URLSearchParams({ event: id, ...(occurrence ? { occurrence } : {}) });

export function eventMessageId(content: unknown): string | null {
  if (!content || typeof content !== "object" || !("event_id" in content)) return null;
  return typeof content.event_id === "string" && content.event_id ? content.event_id : null;
}

function EventInformation({ icon, children }: { icon: string; children: React.ReactNode }) {
  return <div className="cl-event-info"><Icon n={icon} s={17} /><span>{children}</span></div>;
}

export function EventAnnouncement({ event }: { event: CalendarEvent }) {
  const inactive = event.status === "canceled" || event.status === "ended";
  const privateVenue = event.access === "private" && !event.joined && !event.can_manage;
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
      {!inactive && event.conference && <EventInformation icon="videocam">Chatterloop Conference</EventInformation>}
      <div className="cl-event-links">
        <Link className="cl-event-link cl-event-link--primary" to={href}>{event.can_request ? "Request to join" : "View event"}</Link>
        {!inactive && event.conference?.slug && <Link className="cl-event-link" to={`/conference/${encodeURIComponent(event.conference.slug)}`}>Conference</Link>}
        {!inactive && event.venue && <Link className="cl-event-link" to={eventMapHref(event.id, event.occurrence_id)}>Map</Link>}
      </div>
    </div>
  </article>;
}

export function EventMessageCard({ eventId }: { eventId: string }) {
  const [event, setEvent] = useState<CalendarEvent | null>();
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    let visible = !window.IntersectionObserver;
    let loading = false;
    setEvent(undefined);
    const refresh = () => {
      if (!visible || document.hidden || loading) return;
      loading = true;
      void calendarApi.detail(eventId).then((data) => {
        if (active) setEvent(data);
      }, (error) => {
        if (active) setEvent((previous) => error?.response?.status === 404 ? null : previous ?? null);
      }).finally(() => { loading = false; });
    };
    const observer = window.IntersectionObserver ? new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      refresh();
    }) : null;
    if (element.current) observer?.observe(element.current);
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      observer?.disconnect();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [eventId]);
  return <div ref={element} className="cl-event-message">
    {event ? <EventAnnouncement event={event} /> : <div role="status" className="cl-event-unavailable">
      <Icon n="event" s={18} />{event === undefined ? "Loading event…" : "Event unavailable"}
    </div>}
  </div>;
}
