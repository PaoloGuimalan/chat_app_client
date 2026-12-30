import { useCallback, useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { useLocation, useMatch, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useTheme } from "@/reusables/design";
import { getActiveAvatar } from "@/reusables/hooks/reusable";
import type { AuthenticationInterface } from "@/reusables/vars/interfaces";
import { CALENDAR_PATH, calendarApi, eventError, eventHref, eventHttpStatus, useCalendarAvailability } from "./calendarApi";
import type { CalendarEvent, EditableEvent } from "./calendarApi";
import { deviceZone, initialComposerDay } from "./calendarDates";
import { CalendarScreen } from "./CalendarScreen";
import type { CalendarIdentity } from "./CalendarScreen";
import { EventComposer } from "./EventComposer";
import { EventDetails } from "./EventDetails";
import { ProfileEventsPage } from "./ProfileEvents";
import { Button, Header } from "./calendarUi";
import "./calendar.css";

function EventRoute({ id, slot, editing, onlyOccurrence, identity, account, zone, mobile, returnTo }: {
  id: string;
  slot: string | null;
  editing: boolean;
  onlyOccurrence: boolean;
  identity: CalendarIdentity;
  account: string;
  zone: string;
  mobile: boolean;
  returnTo: string;
}) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [state, setState] = useState<{ event?: CalendarEvent | EditableEvent; error?: string }>({});
  const request = useRef<AbortController>();
  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const event = editing && !onlyOccurrence ? await calendarApi.editData(id, controller.signal)
        : await calendarApi.detail(id, slot, controller.signal);
      if (!controller.signal.aborted) setState({ event });
      return controller.signal.aborted ? undefined : event;
    } catch (reason) {
      if (!controller.signal.aborted) setState({ error: eventHttpStatus(reason) === 404
        ? "This event is unavailable."
        : eventError(reason, "Couldn’t load the event.") });
      return undefined;
    }
  }, [editing, id, onlyOccurrence, slot]);

  useEffect(() => { void refresh(); return () => request.current?.abort(); }, [refresh]);

  if (!state.event) return <>
    {mobile ? <Header title="Event details" onBack={() => navigate(returnTo)} /> :
      <div className="ev-detail-nav"><Button icon={ArrowLeft} look="quiet" onClick={() => navigate(returnTo)}>Back</Button></div>}
    <div className="ev-body ev-detail-body">
      <div className="ev-detail-layout" aria-busy={!state.error}>
        <div className="ev-surface ev-pad ev-stack">
          {state.error ? <><p role="alert">{state.error}</p><div><Button look="soft" onClick={() => void refresh()}>Try again</Button></div></> : <>
            <span className="ev-sr-only" role="status">Loading event</span>
            <div className="ev-loading-lines" aria-hidden="true"><i /><i /></div>
            <div className="ev-detail-metadata ev-loading-lines" aria-hidden="true"><i /><i /></div>
          </>}
        </div>
      </div>
    </div>
  </>;

  const closeEdit = () => navigate(eventHref(id, slot), { replace: true, state: { calendarReturn: returnTo } });
  if (editing && state.event.can_manage && (!onlyOccurrence || state.event.occurrence_id)) {
    return <EventComposer identity={identity} account={account} zone={zone} mobile={mobile}
      day={initialComposerDay(null, zone)} event={state.event} onlyOccurrence={onlyOccurrence}
      onClose={closeEdit} onSave={(event) => navigate(eventHref(event.id, event.occurrence_id ?? slot), {
        replace: true, state: { calendarReturn: returnTo },
      })} />;
  }

  return <EventDetails event={state.event} viewerZone={zone} mobile={mobile}
    showActivity={params.get("tab") === "notifications"} back={() => navigate(returnTo)}
    onCloseActivity={() => {
      if (params.get("tab") === "notifications") navigate(eventHref(id, slot), { replace: true, state: { calendarReturn: returnTo } });
    }}
    onRefresh={refresh} onEdit={(single) => {
      const search = new URLSearchParams();
      if (state.event?.occurrence_id) search.set("occurrence", state.event.occurrence_id);
      if (single) search.set("scope", "occurrence");
      navigate("/events/" + encodeURIComponent(id) + "/edit?" + search.toString(), {
        state: { calendarReturn: returnTo },
      });
    }} />;
}

function visibleCalendarReturn(value: unknown) {
  return typeof value === "string" && (value === CALENDAR_PATH || value.startsWith(CALENDAR_PATH + "?") ||
    /^\/mapfeed(?:\?.*)?$/.test(value) || /^\/events\/profile\/[^/?#\\]+(?:\?.*)?$/.test(value) ||
    /^\/(?:communities\/)?[^/?#\\]+$/.test(value))
    ? value : CALENDAR_PATH;
}

export function CalendarRoute({ mobile }: { mobile: boolean }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { theme } = useTheme();
  const authentication = useSelector(({ authentication }: { authentication: AuthenticationInterface }) => authentication);
  const active = authentication.active_entity_context;
  const avatar = getActiveAvatar(authentication);
  const identity: CalendarIdentity = {
    id: active?.id || authentication.user.entity_id,
    name: active?.is_switched ? active.name || "Active page" : [authentication.user.fullName?.firstName, authentication.user.fullName?.lastName]
      .filter(Boolean).join(" ") || authentication.user.username || "Your profile",
    type: active?.is_switched ? "page" : "user",
    profile: avatar.src,
    realmId: active?.is_switched ? active.realm_id : null,
  };
  const profile = useMatch("/events/profile/:entityId");
  const { availability, retry } = useCalendarAvailability(!profile);
  const create = Boolean(useMatch("/calendar/new"));
  const calendar = Boolean(useMatch("/calendar"));
  const event = useMatch("/events/:id");
  const alias = useMatch("/calendar/:id");
  const editing = useMatch("/events/:id/edit");
  const id = event?.params.id ?? editing?.params.id ?? alias?.params.id;
  const returnTo = visibleCalendarReturn(location.state?.calendarReturn);
  const zone = deviceZone();
  const requestedSlot = params.get("occurrence");
  const slot = requestedSlot && /^\d{4}-\d{2}-\d{2}$/.test(requestedSlot) ? requestedSlot : null;
  const account = authentication.user.entity_id;
  let contents;

  if (profile?.params.entityId) {
    contents = <ProfileEventsPage key={identity.id + ":" + profile.params.entityId} entityId={profile.params.entityId} mobile={mobile} />;
  } else if (availability === "enabled" && create) {
    contents = <EventComposer key={identity.id} identity={identity} account={account} zone={zone} mobile={mobile}
      day={initialComposerDay(params.get("date"), zone)} onlyOccurrence={false}
      onClose={() => navigate(returnTo)} onSave={(saved) => navigate(eventHref(saved.id, saved.occurrence_id), {
        replace: true, state: { calendarReturn: returnTo },
      })} />;
  } else if (availability === "enabled" && id) {
    contents = <EventRoute key={identity.id + ":" + location.pathname + ":" + slot} id={id} slot={slot} editing={Boolean(editing)}
      onlyOccurrence={params.get("scope") === "occurrence"} identity={identity} account={account} zone={zone} mobile={mobile} returnTo={returnTo} />;
  } else if (calendar && (availability === "enabled" || availability === "checking")) {
    contents = <CalendarScreen key={identity.id} identity={identity} mobile={mobile} zone={zone}
      checkingAccess={availability === "checking"} />;
  } else {
    const checking = availability === "checking";
    contents = <>
      {mobile && <Header title="Calendar" onBack={() => navigate("/user")} />}
      <div className="ev-body">
        {!mobile && <div className="ev-page-heading"><h1>Calendar</h1></div>}
        <div className="ev-surface ev-pad ev-stack ev-route-feedback">
          <p role={checking ? "status" : "alert"}>{checking ? "Loading calendar…" : availability === "error"
            ? "Couldn’t check calendar access." : "Calendar is unavailable."}</p>
          {availability === "error" && <div><Button look="soft" onClick={retry}>Try again</Button></div>}
        </div>
      </div>
    </>;
  }

  return <div className={"cl-redesign cl-calendar" + (mobile ? " cl-calendar-mobile" : "")} data-theme={theme}>{contents}</div>;
}
