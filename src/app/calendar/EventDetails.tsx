import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Bell, CalendarDays, Check, ChevronRight, Clock, Globe, Lock, Mail, MapPin, Play, Plus, Repeat2, Share2, UserPlus, Users, Video, X } from "lucide-react";
import { MdOutlineHandshake } from "react-icons/md";
import { calendarApi, eventError, eventHostingRealm, eventShareReference, hostLabel } from "./calendarApi";
import SharePostButton from "@/app/tabs/profile/user/SharePostButton";
import { NewPostModal } from "@/app/widgets/modals/CreatePost/NewPostModal";
import SendPostModal from "@/app/widgets/modals/CreatePost/SendPostModal";
import CreateMomentModal from "@/app/tabs/moments/CreateMomentModal";
import type { CalendarEvent, EventInvite, InvitePerson } from "./calendarApi";
import { dateLabel, dateValue, eventDate, eventRange } from "./calendarDates";
import { Button, Dialog, EventAvatar, Filters, Glyph, Header, Info, Notice, PickerFeedback, Row, SearchField } from "./calendarUi";
import { usePickerPage } from "./usePickerPage";
import { EventRealmName, eventMapHref } from "./EventAnnouncement";
import { EventMembers, EventNotifications } from "./EventPeople";

const statuses = [["", "All"], ["pending", "Pending"], ["accepted", "Accepted"], ["declined", "Declined"]] as const;
type InviteFilter = typeof statuses[number][0];
type Panel = "edit" | "cancel" | "invite" | "share-feed" | "share-message" | "share-moment";
type Subview = "invites" | "requests" | "members" | "notifications";
type Decision = "accepted" | "declined" | "revoked";

function participantName(invite: EventInvite) {
  const details = invite.target_entity?.details;
  return details?.name || [details?.first_name, details?.last_name].filter(Boolean).join(" ") || invite.target_email || "Chatterloop user";
}

function dateSent(value: string) {
  if (!value) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function badge(event: CalendarEvent) {
  if (event.status === "canceled") return { text: "Canceled", color: "gold", icon: X };
  if (event.status === "ended") return { text: "Ended", color: "", icon: Clock };
  if (event.status === "live") return { text: "In progress", color: "green", icon: Play };
  if (event.can_manage) return { text: "Hosting", color: "rose" };
  if (event.attendance === "invited") return { text: "Invitation", color: "gold", icon: Mail };
  if (event.attendance === "request_pending") return { text: "Request pending", color: "gold", icon: Clock };
  if (event.attendance === "invitation_declined") return { text: "Invitation declined", color: "", icon: X };
  if (event.joined) return { text: "Joined", color: "green", icon: Check };
  if (event.access === "private") return { text: "Private", color: "", icon: Lock };
  if (event.access === "only_me") return { text: "Only me", color: "", icon: Lock };
  return { text: "Public", color: "", icon: Globe };
}

function SendInvites({ eventId, onSent, close }: {
  eventId: string; onSent: () => void; close: () => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Record<string, InvitePerson>>({});
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const people = usePickerPage(calendarApi.people, query.trim(), query.trim().length >= 2);

  async function send() {
    const recipients = Object.keys(selected);
    if (!recipients.length || working) return;
    setWorking(true); setError("");
    const results = await Promise.allSettled(recipients.map((id) => calendarApi.invite(eventId, id)));
    const failure = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    const sent = results.filter((result) => result.status === "fulfilled").length;
    setWorking(false);
    if (sent) onSent();
    if (failure) {
      setSelected((prior) => Object.fromEntries(recipients.filter((_, index) => results[index].status === "rejected")
        .map((id) => [id, prior[id]])));
      setError(eventError(failure.reason, "Couldn’t send one or more invitations."));
    } else close();
  }

  return <Dialog title="Invite people" onClose={() => { if (!working) close(); }}>
    <SearchField label="Search people" placeholder="Search by name or handle" value={query} onChange={setQuery} />
    <div className="ev-pick-results">
      {people.results.map((person) => <label key={person.entity_id} className="ev-check ev-row ev-invite-history-row">
        <EventAvatar name={person.display_name} profile={person.profile} />
        <span className="ev-spacer"><strong>{person.display_name}</strong><br /><span className="ev-muted">@{person.handle}</span></span>
        <input type="checkbox" checked={Boolean(selected[person.entity_id])} disabled={working} onChange={({ target }) => {
          setSelected((prior) => {
            if (target.checked) return { ...prior, [person.entity_id]: person };
            const next = { ...prior }; delete next[person.entity_id]; return next;
          });
        }} />
      </label>)}
      {!people.loading && !people.error && !people.results.length &&
        <p className="ev-muted">{query.trim().length >= 2 ? "No matching people." : "Enter a name or handle to find people."}</p>}
      <PickerFeedback {...people} />
    </div>
    {error && <p className="ev-feedback" role="alert">{error}</p>}
    <div className="ev-actions ev-end">
      {Object.keys(selected).length > 0 && <span className="ev-muted">{Object.keys(selected).length} selected</span>}
      <Button icon={Mail} look="primary" disabled={working || !Object.keys(selected).length} onClick={() => void send()}>
        {working ? "Sending…" : "Send invitation"}
      </Button>
    </div>
  </Dialog>;
}

function InviteHistory({ event, kind, attempt, activeAction, onDecide, requestId }: {
  event: CalendarEvent; kind: EventInvite["kind"]; attempt: number; activeAction: string;
  onDecide: (invite: string, action: Decision) => void;
  requestId?: string;
}) {
  const [filter, setFilter] = useState<InviteFilter>("");
  const load = useCallback((status: string, page: number, signal: AbortSignal) =>
    calendarApi.invites(event.id, kind, kind === "request" ? "pending" : status || undefined, page, signal, requestId),
  [event.id, kind, requestId]);
  const list = usePickerPage(load, filter, true, attempt);
  return <>
    {kind === "invite" && <Filters current={filter} values={statuses} label="Invitation status" select={setFilter} />}
    {list.results.map((item) => {
      const name = participantName(item);
      const active = activeAction === item.id;
      return <div className="ev-row ev-invite-history-row" key={item.id}>
        <EventAvatar name={name} profile={item.target_entity?.details?.profile} />
        <div className="ev-spacer"><strong>{name}</strong><p className="ev-muted">{dateSent(item.created_at)}</p></div>
        {kind === "request" ? <div className="ev-actions ev-request-actions">
          <Button icon={Check} look="soft" disabled={Boolean(activeAction)} onClick={() => onDecide(item.id, "accepted")}>{active ? "Saving…" : "Approve"}</Button>
          <Button look="quiet" disabled={Boolean(activeAction)} onClick={() => onDecide(item.id, "declined")}>Decline</Button>
        </div> : <span className={"ev-chip ev-capitalize " + (item.status === "accepted" ? "ev-green" : item.status === "declined" ? "ev-rose" : "ev-gold")}>
          {item.status.replace(/_/g, " ")}
        </span>}
      </div>;
    })}
    {!list.results.length && !list.loading && !list.error && <p className="ev-muted">
      {kind === "invite" ? "No " + (filter ? filter + " " : "") + "invitations." : "No pending join requests."}
    </p>}
    <PickerFeedback {...list} />
  </>;
}

export function EventDetails({ event, viewerZone, mobile, showActivity, onEdit, back, onRefresh, onCloseActivity }: {
  event: CalendarEvent; viewerZone: string; mobile: boolean; onEdit: (onlyOccurrence: boolean) => void; back: () => void;
  showActivity?: boolean;
  onCloseActivity: () => void;
  onRefresh: () => Promise<CalendarEvent | undefined>;
}) {
  const navigate = useNavigate();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [subview, setSubview] = useState<Subview | null>(() =>
    showActivity && event.can_manage && event.access !== "only_me" ? "notifications" : null);
  const [requestId, setRequestId] = useState<string>();
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [sent, setSent] = useState(false);
  const [counts, setCounts] = useState<{ pending: number; invites: number }>();
  const completed = event.status === "ended" || event.status === "canceled";
  const manager = event.can_manage;
  const canLeave = event.can_leave ?? (event.joined && !manager);
  const management = manager && !completed && event.access !== "only_me";
  const canOpenMembers = event.access !== "only_me" && (event.joined || manager);
  const hostingRealm = eventHostingRealm(event);
  const allowed = event.access === "public" || event.joined || manager;
  const showMap = allowed && event.venue?.latitude != null && event.venue.longitude != null;
  const meeting = allowed && !completed && (event.conference || event.external_meeting_url);
  const externalLink = event.external_meeting_url && /^https?:\/\//i.test(event.external_meeting_url) ? event.external_meeting_url : null;
  const recurring = event.repeat_frequency !== "none";
  const thisOccurrence = recurring && Boolean(event.occurrence_id);
  const status = badge(event);
  const StatusIcon = status.icon;

  useEffect(() => {
    if (!manager) return;
    const changed = (signal: Event) => {
      if ((signal as CustomEvent).detail?.event_id === event.id) setAttempt((value) => value + 1);
    };
    document.addEventListener("event-notifications-changed", changed);
    return () => document.removeEventListener("event-notifications-changed", changed);
  }, [event.id, manager]);

  useEffect(() => {
    if (!management) return;
    const controller = new AbortController();
    void Promise.all([
      calendarApi.invites(event.id, "request", "pending", 1, controller.signal),
      calendarApi.invites(event.id, "invite", undefined, 1, controller.signal),
    ]).then(([requests, history]) => {
      if (!controller.signal.aborted) setCounts({ pending: requests.count, invites: history.count });
    }).catch(() => { if (!controller.signal.aborted) setCounts(undefined); });
    return () => controller.abort();
  }, [management, event.id, attempt]);

  async function run(action: string, operation: () => Promise<unknown>, updated?: () => void) {
    if (working) return;
    setWorking(action); setError("");
    try { await operation(); updated?.(); }
    catch (reason) { setError(eventError(reason, "Couldn’t update the event.")); }
    finally { setWorking(""); }
  }

  const attendance = (action: "join" | "request" | "leave") =>
    void run(action, async () => { await calendarApi.participate(event.id, action); await onRefresh(); });
  const answer = (id: string, action: Decision) =>
    void run(id, async () => { await calendarApi.decide(event.id, id, action); await onRefresh(); },
      () => setAttempt((value) => value + 1));
  function cancel(single: boolean) {
    void run("cancel", async () => {
      await calendarApi.cancel(event.id, single ? event.occurrence_id : null);
      await onRefresh();
    }, () => setPanel(null));
  }

  const edit = () => { if (thisOccurrence) setPanel("edit"); else onEdit(false); };
  const sentNotice = sent && <Notice icon={Check}>Invitation sent.</Notice>;

  const primaryActions = !completed && (manager ? <>
    <Button look="primary" onClick={edit} disabled={Boolean(working)}>Edit event</Button>
    <Button look="danger" onClick={() => setPanel("cancel")} disabled={Boolean(working)}>Cancel event</Button>
  </> : event.attendance === "invited" && event.invite_id ? <>
    <Button look="primary" icon={Check} disabled={Boolean(working)} onClick={() => answer(event.invite_id!, "accepted")}>Accept invitation</Button>
    <Button disabled={Boolean(working)} onClick={() => answer(event.invite_id!, "declined")}>Decline</Button>
  </> : event.attendance === "request_pending" && event.invite_id ?
    <Button disabled={Boolean(working)} onClick={() => answer(event.invite_id!, "revoked")}>Withdraw request</Button>
    : event.can_request ? <Button icon={Plus} look="primary" disabled={Boolean(working)} onClick={() => attendance("request")}>Request to join</Button>
        : event.can_join && <Button icon={Plus} look="primary" disabled={Boolean(working)} onClick={() => attendance("join")}>Join event</Button>);

  const accessBlock = management || (!completed && !manager && (event.access !== "only_me" &&
    (!allowed || event.venue || meeting || event.meeting_format === "online" || event.meeting_format === "hybrid")));
  const openConference = event.conference?.slug
    ? "/conference/" + encodeURIComponent(event.conference.slug)
    : event.conference?.id ? "/conference/" + encodeURIComponent(event.conference.id) : null;
  const locationLine = event.venue &&
    <Info icon={MapPin} title={event.venue.label || event.venue.place?.name || "Dropped pin"}
      detail={[event.venue.address, event.venue.instructions].filter(Boolean).join(" · ")} />;

  const goBack = subview ? () => {
    if (subview === "notifications") onCloseActivity();
    setSubview(subview === "requests" && requestId ? "notifications" : null);
    setRequestId(undefined);
    setError("");
  } : back;
  const pageTitle = subview === "invites" ? "Invited people" : subview === "requests" ? "Join requests" :
    subview === "members" ? "Members" : subview === "notifications" ? "Notifications" : "Event details";
  return <>
    {mobile ? <Header title={pageTitle} subtitle={subview === "notifications" ? event.title : undefined} onBack={goBack} /> :
      <div className="ev-detail-nav ev-aligned-nav">
        <Button icon={ArrowLeft} look="quiet" onClick={goBack}>{subview === "notifications" ? "Back to event" : "Back"}</Button>
        {subview === "notifications" && <div className="ev-row ev-nav-identity"><Glyph /><strong>{event.title}</strong></div>}
      </div>}
    <div className="ev-body ev-detail-body">
    {subview === "notifications" && manager && event.access !== "only_me" ? <EventNotifications eventId={event.id} revision={attempt} showHeading={!mobile} onReview={(id) => {
      setRequestId(id); setSubview("requests");
    }} /> : subview === "members" && canOpenMembers ? <EventMembers eventId={event.id} /> :
      subview === "requests" && manager ? <section className="ev-surface ev-pad ev-stack ev-invite-view" aria-label="Join requests">
        <h2 className="ev-title">Join requests</h2>
        <InviteHistory event={event} kind="request" attempt={attempt} requestId={requestId} activeAction={working} onDecide={answer} />
        {error && <p className="ev-feedback" role="alert">{error}</p>}
      </section> : subview === "invites" && manager ? <section className="ev-surface ev-pad ev-stack ev-invite-view" aria-label="Invited people">
      <div className="ev-row"><div className="ev-spacer"><h1 className="ev-title">Invited people</h1><p className="ev-muted">{event.title}</p></div>
        <Button icon={Plus} look="soft" onClick={() => setPanel("invite")}>Invite</Button>
      </div>
      {sentNotice}
      <InviteHistory event={event} kind="invite" attempt={attempt} activeAction={working} onDecide={answer} />
    </section> : <div className="ev-detail-layout">
      <section className="ev-surface ev-pad ev-stack ev-detail-card">
        <div>
          <header className="ev-detail-head"><Glyph /><div><h1>{event.title}</h1>
            <div className="ev-actions ev-event-chips">
              <span className={"ev-chip " + (status.color ? "ev-" + status.color : "")}>{StatusIcon && <StatusIcon aria-hidden="true" />}{status.text}</span>
              {recurring && <span className="ev-chip"><Repeat2 />{event.repeat_frequency === "daily" ? "Daily" : "Weekly"}</span>}
              {event.is_rescheduled && !completed && <span className="ev-chip ev-gold"><CalendarDays />Rescheduled</span>}
            </div>
          </div></header>
          <div className="ev-row ev-detail-metadata">
            <EventAvatar name={event.host.name} profile={event.host.profile} host={event.host.type === "community"} />
            <div className="ev-header-copy"><strong>{event.host.name}</strong>
              <p className="ev-muted">Hosted by · {hostLabel(event.host.type)}</p></div>
          </div>
          {hostingRealm && <div className="ev-event-hosting-realm">
            <Info icon={MdOutlineHandshake} title="Hosted with" detail={<EventRealmName realm={hostingRealm} compact />} />
          </div>}
          <div className="ev-event-access">
            <Info icon={Lock} title="Event access" detail={event.access === "only_me" ? "Only me" : event.access === "private" ? "Private" : "Public"} />
          </div>
        </div>
        <div className="ev-detail-metadata ev-stack">
          <Info icon={Clock} title={eventDate(event.starts_at, viewerZone)}
            detail={<>{eventRange(event.starts_at, event.ends_at, viewerZone)}
              {event.time_zone !== viewerZone && <><br />{eventDate(event.starts_at, event.time_zone)} · {eventRange(event.starts_at, event.ends_at, event.time_zone)} ({event.time_zone.replace(/_/g, " ")})</>}</>} />
          {!allowed ? <Notice icon={Lock}>The venue and meeting link are available after you join.</Notice> : <>
            {locationLine}
            {event.meeting_format === "online" && <Info icon={Video} title="Online" detail={event.conference ? "Chatterloop Conference" : externalLink ? "External meeting" : undefined} />}
            {event.meeting_format !== "online" && event.conference && <Info icon={Video} title="Chatterloop Conference" />}
          </>}
        </div>
        {event.description && <section className="ev-detail-metadata"><h2 className="ev-subtitle">Description</h2>
          <p className="ev-description">{event.description}</p>
        </section>}
        {(primaryActions || canLeave) && <div className="ev-actions ev-detail-actions">
          {primaryActions}
          {canLeave && <Button disabled={Boolean(working)} onClick={() => attendance("leave")}>Leave event</Button>}
        </div>}
        {error && !panel && <p className="ev-feedback" role="alert">{error}</p>}
      </section>
      <aside className="ev-stack">
        {(canOpenMembers || (!completed && (accessBlock || (manager && meeting)))) && <section className="ev-surface ev-pad ev-stack">
          <h2 className="ev-subtitle">{manager && event.access !== "only_me" ? "Manage event" : "Event access"}</h2>
          {manager && event.access !== "only_me" && <Row title="Notifications" mark={<Glyph icon={Bell} />} onClick={() => setSubview("notifications")} />}
          {canOpenMembers && <Row title="Members" mark={<Glyph icon={Users} />} onClick={() => setSubview("members")} />}
          {management && <>
            <Row title="Join requests" detail={counts ? counts.pending + " pending" : undefined} mark={<Glyph icon={Users} />} onClick={() => setSubview("requests")} />
            <Row title="Invited people" detail={counts ? counts.invites + " sent" : undefined} mark={<Glyph icon={Mail} />} onClick={() => setSubview("invites")} />
            <Row title="Invite people" detail="Send an event invitation" mark={<Glyph icon={UserPlus} />} onClick={() => setPanel("invite")} />
            {sentNotice}
          </>}
          {!completed && (allowed ? <>
            {openConference && <Row title="Open conference" detail="Chatterloop lobby" mark={<Glyph icon={Video} />} onClick={() => navigate(openConference)} />}
            {externalLink && <Row title="Open meeting link" detail="External meeting" mark={<Glyph icon={Video} />} href={externalLink} />}
            {!manager && !event.joined && (event.meeting_format === "online" || event.meeting_format === "hybrid") &&
              <Notice icon={Video}>The meeting link is available to attendees.</Notice>}
          </> : <Notice icon={Lock}>Invitation or approval is required to join.</Notice>)}
          {canOpenMembers && <SharePostButton
            label="Share event" className="ev-list-action" onShareToFeed={() => setPanel("share-feed")}
            onSendInMessage={() => setPanel("share-message")} onAddToMoment={() => setPanel("share-moment")}>
            <Glyph icon={Share2} /><span className="ev-copy"><strong>Share event</strong></span><ChevronRight aria-hidden="true" />
          </SharePostButton>}
        </section>}
        {showMap && event.venue && <section className="ev-surface ev-pad ev-map-card">
          <Row title="View on map" detail={event.venue.label || event.venue.place?.name || "Dropped pin"}
            mark={<Glyph icon={MapPin} />} onClick={() => navigate(eventMapHref(event.id, event.occurrence_id))} />
        </section>}
        {(event.joined || manager) && !completed && <section className="ev-surface ev-pad">
          <Info icon={Bell} title="Push reminder" detail="1 hour before the event" />
        </section>}
      </aside>
    </div>}
    {panel === "invite" && management && <SendInvites eventId={event.id} close={() => setPanel(null)}
      onSent={() => { setSent(true); setAttempt((value) => value + 1); }} />}
    {canOpenMembers && panel === "share-feed" && <NewPostModal toShare sharedEvent={event}
      setcreateposttext={() => {}} getpostprocess={() => {}} onclose={() => setPanel(null)} />}
    {canOpenMembers && panel === "share-message" && <SendPostModal sharedEvent={eventShareReference(event)} onClose={() => setPanel(null)} />}
    {canOpenMembers && panel === "share-moment" && <CreateMomentModal sharedEvent={event} onClose={() => setPanel(null)} />}
    {panel === "edit" && <Dialog title="Edit recurring event" onClose={() => setPanel(null)}>
      <Row title="This occurrence" detail={event.occurrence_id ? dateLabel(dateValue(event.occurrence_id), { dateStyle: "long" }) + " only" : undefined}
        onClick={() => { setPanel(null); onEdit(true); }} mark={<Glyph />} />
      <Row title="Entire series" detail="Apply changes to the recurring series" onClick={() => { setPanel(null); onEdit(false); }} mark={<Glyph icon={Repeat2} />} />
    </Dialog>}
    {panel === "cancel" && <Dialog title={thisOccurrence ? "Cancel recurring event" : "Cancel event"} onClose={() => {
      if (!working) { setPanel(null); setError(""); }
    }}>
      {thisOccurrence ? <>
        <Row title="This occurrence" detail={event.occurrence_id ? dateLabel(dateValue(event.occurrence_id), { dateStyle: "long" }) + " only" : undefined}
          onClick={() => cancel(true)} mark={<Glyph />} />
        <Row title="Entire series" detail="Cancel all upcoming occurrences" onClick={() => cancel(false)} mark={<Glyph icon={Repeat2} />} />
      </> : <><p>Cancel {event.title}?</p><div className="ev-actions ev-end">
        <Button look="quiet" disabled={Boolean(working)} onClick={() => setPanel(null)}>Keep event</Button>
        <Button look="danger" disabled={Boolean(working)} onClick={() => cancel(false)}>{working ? "Canceling…" : "Cancel event"}</Button>
      </div></>}
      {error && <p className="ev-feedback" role="alert">{error}</p>}
    </Dialog>}
    </div>
  </>;
}
