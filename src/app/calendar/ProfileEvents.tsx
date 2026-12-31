import { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, ChevronRight } from "lucide-react";
import { Avatar } from "@/reusables/design";
import type { AuthenticationInterface } from "@/reusables/vars/interfaces";
import { calendarApi, eventHref } from "./calendarApi";
import type { ProfileEvent, ProfileEventOwner, ProfileEventScope } from "./calendarApi";
import { deviceZone, eventRange } from "./calendarDates";
import { Button, Filters, Glyph, Header, PickerFeedback } from "./calendarUi";
import { usePickerPage } from "./usePickerPage";
import "./profileEvents.css";

const scopes = [["all", "All"], ["hosted", "Hosted"], ["joined", "Joined"]] as const;

function eventTime(event: ProfileEvent, zone: string) {
  const date = new Intl.DateTimeFormat(undefined, { timeZone: zone, weekday: "short", month: "short", day: "numeric" });
  return date.format(new Date(event.starts_at)) + " · " + eventRange(event.starts_at, event.ends_at, zone);
}

function EmptyCalendarArt() {
  return <span className="cl-profile-events__art" aria-hidden="true">
    <span className="cl-profile-events__art-back" />
    <span className="cl-profile-events__art-front"><span className="cl-profile-events__art-rings" />
      <span className="cl-profile-events__art-days"><i /><i /><i /><i /><i /><i /></span>
    </span>
  </span>;
}

export function ProfileEventsWidget({ entityId }: { entityId: string }) {
  const viewer = useSelector(({ authentication }: { authentication: AuthenticationInterface }) => authentication.auth
    ? authentication.active_entity_context?.id || authentication.user.entity_id : "");
  return viewer && entityId ? <ProfileEventsPreview key={viewer + ":" + entityId} entityId={entityId} /> : null;
}

function ProfileEventsPreview({ entityId }: { entityId: string }) {
  const [events, setEvents] = useState<ProfileEvent[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const location = useLocation();
  const listHref = "/events/profile/" + encodeURIComponent(entityId);
  const zone = deviceZone();
  useEffect(() => {
    const controller = new AbortController();
    void calendarApi.profileEvents(entityId, "all", 1, 2, controller.signal).then((data) => {
      if (!controller.signal.aborted) setEvents(data.results);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [entityId, attempt]);

  return <section className={"cl-profile-surface cl-profile-events" + (events?.length === 0 ? "" : " cl-profile-events--populated")} aria-label="Upcoming events">
    <header className="cl-profile-events__header">
      <h2><CalendarDays size={17} aria-hidden="true" /> Events</h2>
      <Link to={listHref}>View more</Link>
    </header>
    {failed ? <div className="cl-profile-events__feedback">
      <span role="status">Couldn’t load events</span><button type="button" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Retry</button>
    </div> : events === undefined ? <div className="cl-profile-events__rows">
      <div className="cl-profile-events__skeleton" role="status" aria-label="Loading upcoming events"><i /><i /></div>
    </div> : events.length ? <div className="cl-profile-events__rows">
      {events.map((event) => <Link className="cl-profile-events__row" key={event.id} to={eventHref(event.id, event.occurrence_id)}
        state={{ calendarReturn: location.pathname }}>
        <span><strong>{event.title}</strong><small>{eventTime(event, zone)}</small></span><ChevronRight size={15} aria-hidden="true" />
      </Link>)}
    </div> : <div className="cl-profile-events__empty"><span>No upcoming events</span><EmptyCalendarArt /></div>}
  </section>;
}

export function ProfileEventsPage({ entityId, mobile }: { entityId: string; mobile: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [owner, setOwner] = useState<ProfileEventOwner>();
  const requested = params.get("scope");
  const scope: ProfileEventScope = requested === "hosted" || requested === "joined" ? requested : "all";
  const zone = deviceZone();
  const load = useCallback(async (_query: string, page: number, signal: AbortSignal) => {
    const data = await calendarApi.profileEvents(entityId, scope, page, 20, signal);
    if (!signal.aborted) setOwner(data.owner);
    return data;
  }, [entityId, scope]);
  const list = usePickerPage(load, "", true, scope);
  const back = () => owner ? navigate("/" + encodeURIComponent(owner.handle)) : navigate(-1);
  const avatar = owner && <Avatar id={owner.name} kind={owner.type === "user" ? "user" : "realm"}
    name={owner.name} src={owner.profile} size={mobile ? 28 : 32} />;

  return <>
    {mobile ? <Header title="Events" onBack={back}>{avatar}</Header> :
      <div className="ev-detail-nav ev-aligned-nav">
        <Button icon={ArrowLeft} look="quiet" onClick={back}>Back to profile</Button>
        {owner && <div className="ev-row ev-nav-identity">{avatar}<strong>{owner.name}</strong></div>}
      </div>}
    <main className="ev-body">
      <section className="ev-surface ev-pad ev-stack ev-profile-list" aria-label="Profile events" aria-busy={list.loading}>
        {!mobile && <h1 className="ev-title">Events</h1>}
        <Filters values={scopes} current={scope} label="Filter events" select={(value) =>
          setParams(value === "all" ? {} : { scope: value }, { replace: true })} />
        <div className="ev-profile-list-rows">
          {list.results.map((event) => <Link key={event.id} className="ev-profile-list-row" to={eventHref(event.id, event.occurrence_id)}
            state={{ calendarReturn: location.pathname + location.search }}>
            <Glyph /><span className="ev-copy"><strong>{event.title}</strong><small className="ev-muted">{eventTime(event, zone)}</small>
              <small className="ev-muted">{[event.venue_label, event.access === "only_me" ? "Only me" : event.access === "private" ? "Private" : "Public"].filter(Boolean).join(" · ")}</small></span>
            <span className={"ev-chip " + (event.relation === "hosted" ? "ev-rose" : "ev-green")}>{event.relation === "hosted" ? "Hosted" : "Joined"}</span>
            <ChevronRight aria-hidden="true" />
          </Link>)}
          {!list.loading && !list.error && !list.results.length && <div className="ev-profile-empty-banner">
            <span><CalendarDays size={18} aria-hidden="true" /></span><div><strong>No events to show</strong>
              <p className="ev-muted">Hosted and joined events will appear here.</p></div>
          </div>}
        </div>
        <PickerFeedback {...list} />
      </section>
    </main>
  </>;
}
