import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon, PageFlag } from "@/reusables/design";
import { MdEventNote, MdGroups, MdOutlineHandshake, MdSmartToy } from "react-icons/md";
import { RiVerifiedBadgeFill } from "react-icons/ri";
import { calendarApi, eventHostingRealm, eventHref, type CalendarEvent, type EventHost } from "./calendarApi";
import "./eventAnnouncement.css";

export const eventMapHref = (id: string, occurrence?: string | null) =>
  "/mapfeed?" + new URLSearchParams({ event: id, ...(occurrence ? { occurrence } : {}) });

function EventInformation({ icon, children }: { icon: string | React.ReactElement; children: React.ReactNode }) {
  return <div className="cl-event-info">
    {typeof icon === "string" ? <Icon n={icon} s={17} /> : icon}
    <span>{children}</span>
  </div>;
}

function EventIdentityMarkers({ host, compact = false }: { host: EventHost; compact?: boolean }) {
  if (host.type === "group") return null;
  return <>
    {host.type !== "bot" && host.is_verified && <RiVerifiedBadgeFill size={compact ? 11 : 13} color="var(--brand)" role="img" aria-label="Verified" />}
    <PageFlag realmType={host.type} size={compact ? 11 : 13} />
    {host.type === "community" && <MdGroups size={compact ? 13 : 16} role="img" aria-label="Community" />}
    {host.type === "bot" && <MdSmartToy size={compact ? 11 : 13} role="img" aria-label="Bot" />}
  </>;
}

export function EventRealmName({ realm, compact = false }: { realm: EventHost; compact?: boolean }) {
  return <span className="cl-event-realm">
    <b className="cl-event-realm-name">{realm.name}</b>
    <span className="cl-event-realm-markers"><EventIdentityMarkers host={realm} compact={compact} /></span>
  </span>;
}

export function EventHostByline({ host, compact = false }: {
  host?: EventHost | null;
  compact?: boolean;
}) {
  if (!host?.name) return null;
  return <span className="cl-event-host">
    {!compact && <span>Hosted by</span>}
    <span className="cl-event-host-name" title={host.name}>{host.name}</span>
    <EventIdentityMarkers host={host} compact={compact} />
  </span>;
}

export function EventAnnouncement({ event, showActions = true }: { event: CalendarEvent; showActions?: boolean }) {
  const inactive = event.status === "canceled" || event.status === "ended";
  const privateVenue = event.access === "private" && event.joined !== true && event.can_manage !== true;
  const showMap = !inactive && !privateVenue && event.venue?.latitude != null && event.venue.longitude != null;
  const hostingRealm = eventHostingRealm(event);
  const conferenceSlug = event.conference?.slug?.trim();
  const status = event.status === "canceled" ? "Canceled" : event.status === "ended" ? "Ended" :
    event.status === "live" ? "In progress" : event.is_rescheduled ? "Rescheduled" : null;
  const start = new Date(event.starts_at);
  const end = new Date(event.ends_at);
  const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  const date = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
  const viewerZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const href = eventHref(event.id, event.occurrence_id);
  return <article className="cl-event-announcement" aria-label={event.title}>
    <header className="cl-event-banner" data-inactive={inactive}>
      <span className="cl-event-icon"><Icon n="event" s={20} /></span>
      <div>
        <strong>{event.title}</strong>
        <EventHostByline host={event.host} />
      </div>
    </header>
    <div className="cl-event-body">
      {(status || event.access === "private") && <div className="cl-event-statuses">
        {status && <span>{status}</span>}
        {event.access === "private" && <span>Private</span>}
      </div>}
      {Number.isFinite(+start) && Number.isFinite(+end) && <EventInformation icon="schedule">
        <time dateTime={event.starts_at}>{date.format(start)} · {clock.format(start)}–{clock.format(end)}</time>
        {event.time_zone && event.time_zone !== viewerZone && <small>{event.time_zone.replace(/_/g, " ")}</small>}
      </EventInformation>}
      {hostingRealm && <EventInformation icon={<MdOutlineHandshake size={17} aria-hidden="true" />}>
        Hosted with <EventRealmName realm={hostingRealm} />
      </EventInformation>}
      {inactive ? <p>{event.status === "canceled" ? "The organizer canceled this event." : "This event has ended."}</p> :
        privateVenue ? <EventInformation icon="lock">Venue and meeting link available after joining</EventInformation> :
          event.venue && <EventInformation icon="place">{event.venue.label || event.venue.address}</EventInformation>}
      {!inactive && !privateVenue && event.conference && <EventInformation icon="videocam">Chatterloop Conference</EventInformation>}
      {showActions && <div className="cl-event-links">
        <Link className="cl-event-link cl-event-link--primary" to={href}>{!inactive && event.can_request ? "Request to join" : "View event"}</Link>
        {!inactive && !privateVenue && conferenceSlug && <Link className="cl-event-link" to={`/conference/${encodeURIComponent(conferenceSlug)}`}>Conference</Link>}
        {showMap && <Link className="cl-event-link" to={eventMapHref(event.id, event.occurrence_id)}>Map</Link>}
      </div>}
    </div>
  </article>;
}

export function EventAnnouncementStatus({ children }: { children: React.ReactNode }) {
  return <div role="status" className="cl-event-unavailable"><Icon n="event" s={18} />{children}</div>;
}

function eventMessageReference(content: unknown) {
  return content && typeof content === "object" && "event_id" in content &&
    typeof content.event_id === "string" && content.event_id ? content : null;
}

function eventMessageSnapshot(reference: object, id: string) {
  const event = "event" in reference ? reference.event as CalendarEvent | null : null;
  return event?.id === id && typeof event.title === "string" && event.title.trim() ? event : null;
}

export function eventMessageReplySummary(content: unknown, deleted = false) {
  if (deleted) return "Message deleted";
  const reference = eventMessageReference(content);
  if (!reference) return "Event unavailable";
  if (!("event" in reference)) return "Shared an event";
  return eventMessageSnapshot(reference, String(reference.event_id))?.title || "Event unavailable";
}

export function EventMessageQuote({ content, yourReply }: { content: unknown; yourReply: boolean }) {
  return <div className="div_messages_result_reply">
    <div className="cl-message-bubble cl-message-bubble--quote cl-event-message-quote" data-own={yourReply}>
      <MdEventNote size={18} aria-hidden="true" />
      <div><span className="cl-event-quote-label">Event</span>
        <strong className="ellipsis-2-lines">{eventMessageReplySummary(content)}</strong>
      </div>
    </div>
  </div>;
}

export function EventMessageCard({ content, renderNote }: {
  content: unknown;
  renderNote?: (note: string) => React.ReactNode;
}) {
  const reference = eventMessageReference(content);
  if (!reference) return <EventAnnouncementStatus>Event unavailable</EventAnnouncementStatus>;
  const eventId = String(reference.event_id);
  if ("event" in reference) {
    const event = eventMessageSnapshot(reference, eventId);
    return event
      ? <><EventAnnouncement event={event} />{("shared_event" in reference && reference.shared_event === true &&
          "text" in reference && typeof reference.text === "string" && reference.text.trim()) &&
          renderNote?.(reference.text)}</>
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
