import { useEffect, useId, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Building, Check, Globe, Link2, Lock, MapPin, MessageCircle, Repeat2, User, Users, Video, X } from "lucide-react";
import { RiVerifiedBadgeFill } from "react-icons/ri";
import CommunityName from "@/app/reusables/CommunityName";
import { PageFlag } from "@/reusables/design";
import { GetMyRealmsRequest } from "@/reusables/hooks/requests";
import { generateUUID } from "@/reusables/hooks/reusable";
import { calendarApi, eventError, hostLabel, venueChoice } from "./calendarApi";
import type { CalendarEvent, CommunityHostAs, ConferenceMode, EditableEvent, EventAccess, EventInput, HostOption, MeetingFormat, Page, RepeatFrequency, VenueChoice } from "./calendarApi";
import { dateParts, dateValue, eventScheduleError } from "./calendarDates";
import { Button, Dialog, EventAvatar, Filters, Glyph, Header, Notice, Picker, PickerFeedback, Row, SearchField } from "./calendarUi";
import type { CalendarIdentity } from "./CalendarScreen";
import { VenuePicker } from "./VenuePicker";
import { usePickerPage } from "./usePickerPage";

const repeatNames = [["none", "Does not repeat"], ["daily", "Daily"], ["weekly", "Weekly"]] as const;
const days = [[6, "Sun"], [0, "Mon"], [1, "Tue"], [2, "Wed"], [3, "Thu"], [4, "Fri"], [5, "Sat"]] as const;
const formats = [["in_person", "In person"], ["online", "Online"], ["hybrid", "Hybrid"]] as const;
const accessNames = { public: "Public", private: "Private", only_me: "Only me" } as const;
const accessDetails = {
  public: "Eligible people can join immediately.",
  private: "People need an invitation or approval to join.",
  only_me: "Visible only on your calendar.",
} as const;
const meetings = [
  { mode: "none", name: "No meeting link", detail: "Skip adding a meeting link.", icon: X },
  { mode: "create", name: "Create a Chatterloop conference", detail: "Create a room linked to this event.", icon: Video },
  { mode: "attach", name: "Attach an existing conference", detail: "Select a room you own.", icon: Link2 },
  { mode: "external", name: "External meeting link", detail: "Enter the meeting URL.", icon: Globe },
] as const;
interface Room { id: string; name: string }
interface RealmRoom extends Room { my_role: string; my_role_code?: string; parent: { id: string } | null; event_id?: string | null; deletion_requested_at?: string | null }
type ChoicePanel = "host" | "host-as" | "repeat" | "venue" | "access" | "meeting" | "room" | "audience";
type Audience = NonNullable<EventInput["announcement_audience"]>;

interface Draft {
  host: HostOption;
  hostAs?: CommunityHostAs;
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  repeat: RepeatFrequency;
  weekdays: number[];
  venue: VenueChoice | null;
  instructions: string;
  format: MeetingFormat;
  access: EventAccess;
  meeting: ConferenceMode;
  room: Room | null;
  link: string;
  announcement: Audience | null;
}

function makeDraft(event: CalendarEvent | EditableEvent | undefined, identity: CalendarIdentity, zone: string, date: string): Draft {
  const start = event ? dateParts(event.starts_at, event.time_zone) : { day: date, time: "09:00" };
  const end = event ? dateParts(event.ends_at, event.time_zone) : { day: date, time: "10:00" };
  const destination = event?.community ?? event?.group ?? event?.host;
  const host = destination ? { ...destination, id: destination.realm_id ?? "" } :
    { id: identity.realmId ?? "", entity_id: identity.id, name: identity.name, type: identity.type, profile: identity.profile ?? null };
  if (event && "starts_local" in event) {
    start.day = event.starts_local.slice(0, 10); start.time = event.starts_local.slice(11, 16);
    end.day = event.ends_local.slice(0, 10); end.time = event.ends_local.slice(11, 16);
  }
  const today = dateParts(new Date(), zone).day;
  return {
    host, title: event?.title ?? "", description: event?.description ?? "", startDate: start.day || today, endDate: end.day || today,
    startTime: start.time, endTime: end.time, repeat: event?.repeat_frequency ?? "none", weekdays: event?.repeat_weekdays ?? [],
    venue: venueChoice(event?.venue ?? null), instructions: event?.venue?.instructions ?? "",
    format: event?.meeting_format ?? "in_person", access: event?.access ?? "public", room: event?.conference ?? null,
    meeting: event?.conference ? "attach" : event?.external_meeting_url ? "external" : "none", link: event?.external_meeting_url ?? "",
    announcement: event && "announcement_audience" in event ? event.announcement_audience : null,
  };
}

function TextField({ label, value, onChange, type = "text", required, maxLength }: {
  label: string; value: string; onChange: (value: string) => void; type?: string; required?: boolean; maxLength?: number;
}) {
  return <label className="ev-field">{label}
    {type === "textarea" ? <textarea rows={2} value={value} maxLength={maxLength} onChange={(event) => onChange(event.target.value)} />
      : <input value={value} type={type} required={required} maxLength={maxLength} onChange={(event) => onChange(event.target.value)} />}
  </label>;
}

function HostName({ host, verified = host.is_verified }: { host: HostOption; verified?: boolean }) {
  if (host.type === "community") {
    return <CommunityName community={{ name: host.name, is_verified: verified === true }} compact />;
  }
  return <span className="ev-host-name">
    <span>{host.name}</span>
    {verified && <RiVerifiedBadgeFill size={14} color="var(--brand)" role="img" aria-label="Verified" />}
    <PageFlag realmType={host.type} />
  </span>;
}

function Hosts({ ownHost, onChoose }: { ownHost: HostOption; onChoose: (host: HostOption) => void }) {
  const [query, setQuery] = useState("");
  const hosts = usePickerPage(calendarApi.hosts, query.trim());
  const communities = hosts.results.filter((host) => host.type === "community");
  const groupChats = hosts.results.filter((host) => host.type === "group");
  const groups = [
    { label: ownHost.type === "page" ? "Your page" : "Your profile", entries: [ownHost] },
    { label: "Communities", entries: communities },
    { label: "Other realms", entries: groupChats },
  ];
  return <>
    <SearchField label="Search hosts" placeholder="Search communities and group chats" value={query} onChange={setQuery} />
    <div className="ev-pick-results">
      {groups.map(({ label, entries }) => entries.length > 0 && <div key={label}>
        <h3 className="ev-muted ev-result-heading">{label}</h3>
        {entries.map((host) => <Row key={host.id} title={host.name} detail={hostLabel(host.type)} mark={<EventAvatar
          name={host.name} profile={host.profile} host={host.type === "community"} />} onClick={() => onChoose(host)} />)}
      </div>)}
      {!hosts.loading && !hosts.error && !hosts.next && !communities.length && !groupChats.length &&
        <p className="ev-muted">No other hosts found.</p>}
      <PickerFeedback {...hosts} />
    </div>
  </>;
}

const loadRooms = async (query: string, page: number, signal: AbortSignal) => {
  const result: Page<RealmRoom> | false = await GetMyRealmsRequest(page, 20, "conference", query || undefined, signal);
  if (!result) throw new Error("Couldn’t load conferences.");
  return { next: result.next, results: result.results.filter((room) =>
    (room.my_role_code ?? room.my_role) === "owner" && !room.parent && !room.event_id && !room.deletion_requested_at) };
};

function Rooms({ onChoose }: { onChoose: (room: Room) => void }) {
  const [query, setQuery] = useState("");
  const rooms = usePickerPage(loadRooms, query.trim());
  return <>
    <SearchField label="Search conferences" value={query} onChange={setQuery} />
    <div className="ev-pick-results">
      {rooms.results.map((room) => <Row key={room.id} title={room.name} detail="Conference you own" mark={<Glyph icon={Video} />}
        onClick={() => onChoose(room)} />)}
      {!rooms.loading && !rooms.error && !rooms.results.length && <p className="ev-muted">No available conferences found.</p>}
      <PickerFeedback {...rooms} />
    </div>
  </>;
}

export function EventComposer({ identity, account, zone, mobile, day, event, onlyOccurrence, onClose, onSave }: {
  identity: CalendarIdentity;
  account: string;
  zone: string;
  mobile: boolean;
  day: string;
  event?: CalendarEvent | EditableEvent;
  onlyOccurrence: boolean;
  onClose: () => void;
  onSave: (event: CalendarEvent) => void;
}) {
  const ownHost = makeDraft(undefined, identity, zone, day).host;
  const [initial] = useState(() => makeDraft(event, identity, zone, day));
  const [draft, setDraft] = useState(initial);
  const [idempotencyKey] = useState(() => generateUUID());
  const [panel, setPanel] = useState<ChoicePanel | null>(null);
  const [venueZone, setVenueZone] = useState<{ venue: VenueChoice; zone: string | null }>();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const scheduleErrorId = useId();
  const set = <Key extends keyof Draft>(field: Key, value: Draft[Key]) =>
    setDraft((prev) => ({ ...prev, [field]: value }));
  const eventZone = event?.time_zone ?? zone;
  const venue = draft.venue;
  const venueBased = Boolean(venue && (draft.access === "only_me" || draft.format !== "online"));
  const profile = draft.host.type === "user" || draft.host.type === "page";
  const title = event ? "Edit event" : "New event";
  const fieldsDisabled = working || (event ? !event.can_manage : false);
  const changedVenue = venue !== initial.venue;
  const knownVenueZone = venueZone?.venue === venue ? venueZone?.zone : undefined;
  const needsVenueZone = venueBased && (!event || changedVenue || initial.format === "online");
  const checkingZone = needsVenueZone && knownVenueZone === undefined;
  const formZone = needsVenueZone ? knownVenueZone ?? null : eventZone;
  const start = `${draft.startDate}T${draft.startTime}:00`;
  const end = `${draft.endDate}T${draft.endTime}:00`;
  const scheduleError = useMemo(() => eventScheduleError(start, end, formZone), [start, end, formZone]);
  const scheduleComplete = draft.startDate && draft.startTime && draft.endDate && draft.endTime;
  useEffect(() => {
    if (!venue || !needsVenueZone) return;
    const request = new AbortController();
    void calendarApi.venueZone(eventZone, venue, request.signal).then((timeZone) => {
      if (!request.signal.aborted) setVenueZone({ venue, zone: timeZone });
    }).catch(() => {
      if (!request.signal.aborted) setVenueZone({ venue, zone: null });
    });
    return () => request.abort();
  }, [venue, needsVenueZone, eventZone]);

  function chooseHost(host: HostOption) {
    setDraft((prev) => ({
      ...prev, host, hostAs: host.host_as_options?.[0],
      access: prev.access === "only_me" && host.type !== "user" && host.type !== "page" ? "public" : prev.access,
    }));
    setPanel(null);
  }

  function chooseRepeat(value: RepeatFrequency) {
    setDraft((prev) => ({
      ...prev, repeat: value,
      weekdays: value === "weekly" && !prev.weekdays.length
        ? [(dateValue(prev.startDate || day).getUTCDay() + 6) % 7] : prev.weekdays,
    }));
  }

  function chooseDay(index: number) {
    set("weekdays", draft.weekdays.includes(index) ? draft.weekdays.filter((day) => day !== index) : [...draft.weekdays, index].sort());
  }

  async function save(submission: FormEvent) {
    submission.preventDefault();
    if (fieldsDisabled || checkingZone || scheduleError || !scheduleComplete) return;
    if (!draft.title.trim()) { setError("Enter an event name."); return; }
    if (draft.repeat === "weekly" && !draft.weekdays.length) { setError("Choose at least one weekday."); return; }
    if (!onlyOccurrence && draft.access !== "only_me" && draft.meeting === "attach" && !draft.room) {
      setError("Choose a conference."); return;
    }
    setWorking(true); setError("");
    const basic: Pick<EventInput, "title" | "description" | "starts_local" | "ends_local" | "venue"> = {
      title: draft.title.trim(), description: draft.description, starts_local: start, ends_local: end,
      venue: venue ? { ...venue.input, instructions: draft.instructions } : null,
    };
    const privateCalendar = draft.access === "only_me";
    const all: EventInput = {
      ...basic, device_time_zone: eventZone, access: draft.access, meeting_format: privateCalendar ? null : draft.format,
      repeat_frequency: draft.repeat, repeat_weekdays: draft.weekdays,
      conference: privateCalendar ? "none" : draft.meeting,
      conference_id: !privateCalendar && draft.meeting === "attach" ? draft.room?.id : undefined,
      external_meeting_url: !privateCalendar && draft.meeting === "external" ? draft.link.trim() : null,
      announcement_audience: !privateCalendar && profile ? draft.announcement : null,
    };
    try {
      if (!event) {
        onSave(await calendarApi.create({
          ...all, creation_key: idempotencyKey, parent_id: draft.host.id || null, host_as: draft.hostAs,
        }));
        return;
      }
      const changedSchedule = draft.startDate !== initial.startDate || draft.startTime !== initial.startTime ||
        draft.endDate !== initial.endDate || draft.endTime !== initial.endTime;
      const changedFormat = draft.format !== initial.format;
      const changes: Partial<EventInput> = {};
      if (draft.title !== initial.title) changes.title = basic.title;
      if (draft.description !== initial.description) changes.description = basic.description;
      if (changedSchedule || changedVenue || (!onlyOccurrence && changedFormat)) {
        changes.starts_local = start; changes.ends_local = end;
        if (!onlyOccurrence) changes.device_time_zone = eventZone;
      }
      if (changedVenue) changes.venue = basic.venue;
      else if (draft.instructions !== initial.instructions) changes.venue = { instructions: draft.instructions };
      if (!onlyOccurrence) {
        if (draft.access !== initial.access) changes.access = draft.access;
        if (changedFormat) changes.meeting_format = draft.format;
        if (draft.repeat !== initial.repeat) changes.repeat_frequency = draft.repeat;
        if (draft.weekdays !== initial.weekdays || draft.repeat !== initial.repeat) changes.repeat_weekdays = draft.weekdays;
        if (draft.meeting !== initial.meeting || draft.room?.id !== initial.room?.id || draft.link !== initial.link) {
          changes.conference = all.conference; changes.conference_id = all.conference_id; changes.external_meeting_url = all.external_meeting_url;
        }
      }
      if (!Object.keys(changes).length) { onClose(); return; }
      onSave(await calendarApi.update(event.id, onlyOccurrence ? event.occurrence_id : null, changes));
    } catch (reason) {
      setError(eventError(reason, event ? "Couldn’t save event changes." : "Couldn’t create the event."));
    } finally { setWorking(false); }
  }

  function chooseMeeting(mode: ConferenceMode) {
    setDraft((previous) => ({ ...previous, meeting: mode, room: mode === "attach" ? previous.room : null }));
    setPanel(mode === "attach" && !draft.room ? "room" : null);
  }

  const selectedMeeting = meetings.find((item) => item.mode === draft.meeting);
  const linked = Boolean(event?.conference);
  const currentlyLinked = linked && draft.meeting === "attach";
  const hostChoices = draft.host.host_as_options ?? [];
  const actingHost = draft.hostAs === "self" ? ownHost : draft.host;
  const repeatSummary = draft.repeat === "weekly" && draft.weekdays.length
    ? "Weekly on " + days.filter(([index]) => draft.weekdays.includes(index)).map(([, name]) => name).join(", ")
    : repeatNames.find(([frequency]) => frequency === draft.repeat)?.[1] ?? "";

  return <>
    {mobile && <Header title={title} onBack={onClose} />}
    <div className="ev-body">
      <form className="ev-form" onSubmit={(submission) => void save(submission)}>
        {!mobile && <div className="ev-page-heading"><h1>{title}</h1></div>}
        <fieldset className="ev-form-fields" disabled={fieldsDisabled}>
          <section className="ev-surface ev-form-section">
            <Picker label="Create for" value={draft.host.name} detail={hostLabel(draft.host.type)} disabled={Boolean(event)}
              icon={draft.host.type === "community" ? Users : draft.host.type === "group" ? MessageCircle : User}
              onClick={() => setPanel("host")} />
            {!event && hostChoices.length > 1 && <Picker label="Host as" value={actingHost.name}
              detail={hostLabel(actingHost.type)} icon={draft.hostAs === "self" ? User : Users}
              valueContent={<HostName host={actingHost} verified={draft.hostAs === "self" ? draft.host.activeHostVerified : undefined} />}
              onClick={() => setPanel("host-as")} />}
          </section>
          <section className="ev-surface ev-form-section">
            <h2>What</h2>
            <TextField label="Event name" value={draft.title} onChange={(value) => set("title", value)} required maxLength={160} />
            <TextField label="Description" value={draft.description} onChange={(value) => set("description", value)} type="textarea" maxLength={12_000} />
          </section>
          <section className="ev-surface ev-form-section">
            <h2>When</h2>
            <div className="ev-fields" role="group" aria-label="Event dates and times" aria-describedby={scheduleError && scheduleComplete ? scheduleErrorId : undefined}>
              <TextField label="Start date" value={draft.startDate} onChange={(value) => set("startDate", value)} type="date" required />
              <TextField label="Start time" value={draft.startTime} onChange={(value) => set("startTime", value)} type="time" required />
              <TextField label="End date" value={draft.endDate} onChange={(value) => set("endDate", value)} type="date" required />
              <TextField label="End time" value={draft.endTime} onChange={(value) => set("endTime", value)} type="time" required />
            </div>
            {scheduleError && scheduleComplete && <div className="ev-feedback" id={scheduleErrorId} role="alert">{scheduleError}</div>}
            {checkingZone ? <Notice icon={Globe}>Checking the venue’s time zone…</Notice>
              : needsVenueZone && formZone === null ? <Notice icon={Globe}>Times follow the venue’s local time where available.</Notice>
              : formZone && formZone !== zone ? <Notice icon={Globe}>Times are in {formZone.replace(/_/g, " ")} time.</Notice> : null}
            {!onlyOccurrence && <Picker label="Repeat" value={repeatSummary} icon={Repeat2} onClick={() => setPanel("repeat")} />}
          </section>
          <section className="ev-surface ev-form-section">
            <h2>Where</h2>
            <Picker label="Venue (optional)" value={venue?.name ?? "Choose a venue"} detail={venue?.detail} icon={MapPin} onClick={() => setPanel("venue")} />
            {venue && <TextField label="Location instructions (optional)" value={draft.instructions}
              onChange={(value) => set("instructions", value)} maxLength={5_000} />}
          </section>
          {!onlyOccurrence && draft.access !== "only_me" && <section className="ev-surface ev-form-section">
            <h2>How</h2>
            <div><Filters values={formats} current={draft.format} label="Event format" select={(value) => set("format", value)} tabs /></div>
            <Picker label="Meeting link (optional)" value={currentlyLinked ? draft.room?.name ?? "Chatterloop conference" : selectedMeeting?.name ?? ""}
              icon={Video} onClick={() => setPanel("meeting")} />
            {draft.meeting === "external" && <TextField label="Meeting URL" value={draft.link} onChange={(value) => set("link", value)} type="url" required maxLength={1000} />}
            {draft.meeting === "create" && <Notice icon={Video}>A room will be created for this event.</Notice>}
            {draft.meeting === "attach" && !currentlyLinked && <Picker label="Conference" value={draft.room?.name ?? "Choose a conference"}
              icon={Video} onClick={() => setPanel("room")} />}
          </section>}
          {!onlyOccurrence && <section className="ev-surface ev-form-section">
            <Picker label="Event access" value={accessNames[draft.access]} detail={accessDetails[draft.access]}
              icon={draft.access === "public" ? Globe : Lock} onClick={() => setPanel("access")} />
            {!event && draft.access !== "only_me" && (profile ? <>
              <label className="ev-check"><input type="checkbox" checked={Boolean(draft.announcement)}
                onChange={(change) => set("announcement", change.target.checked ? "connections" : null)} />
                <span><strong>Share to feed</strong><br /><span className="ev-muted">People who can see the post can discover this event.</span></span>
              </label>
              {draft.announcement && <Picker label="Feed audience" value={draft.announcement === "public" ? "Public" : "Connections"}
                icon={Users} onClick={() => setPanel("audience")} />}
            </> : <Notice icon={draft.host.type === "group" ? MessageCircle : Building}>{draft.host.type === "group"
              ? "An event message will be posted to " + draft.host.name + "."
              : "An event card will be posted to the " + draft.host.name + " feed."}</Notice>)}
          </section>}
        </fieldset>
        {error && <div className="ev-feedback" role="alert">{error}</div>}
        <div className="ev-form-footer">
          {!mobile && <Button look="quiet" onClick={onClose} disabled={working}>Cancel</Button>}
          <Button type="submit" look="primary" disabled={fieldsDisabled || checkingZone || Boolean(scheduleError) || !scheduleComplete}>{working ? "Saving…" : event ? "Save changes" : "Create event"}</Button>
        </div>
      </form>
    </div>
    {panel === "host" && <Dialog title="Create for" onClose={() => setPanel(null)}><Hosts ownHost={ownHost} onChoose={chooseHost} /></Dialog>}
    {panel === "host-as" && <Dialog title="Host as" onClose={() => setPanel(null)}>
      {hostChoices.map((mode) => {
        const host = mode === "self" ? ownHost : draft.host;
        return <label key={mode} className="ev-check ev-host-choice">
          <EventAvatar name={host.name} profile={host.profile} host={mode === "community"} />
          <span className="ev-copy">
            <strong><HostName host={host} verified={mode === "self" ? draft.host.activeHostVerified : undefined} /></strong>
            <span className="ev-muted">{hostLabel(host.type)}</span>
          </span>
          <input type="radio" name="host-as" checked={draft.hostAs === mode}
            onChange={() => { set("hostAs", mode); setPanel(null); }} />
        </label>;
      })}
    </Dialog>}
    {panel === "repeat" && <Dialog title="Repeat" onClose={() => setPanel(null)}>
      <Filters values={repeatNames} current={draft.repeat} label="Repeat frequency" select={chooseRepeat} tabs />
      {draft.repeat === "weekly" && <><p className="ev-muted">Repeat on</p><div className="ev-actions" role="group" aria-label="Repeat weekdays">
        {days.map(([index, day]) => <button type="button" className="ev-filter" aria-pressed={draft.weekdays.includes(index)} key={day}
          onClick={() => chooseDay(index)}>{day}</button>)}
      </div></>}
      <div className="ev-actions ev-end"><Button icon={Check} look="primary" onClick={() => setPanel(null)}>Done</Button></div>
    </Dialog>}
    {panel === "venue" && <VenuePicker account={account} selected={venue} onClose={() => setPanel(null)}
      onSelect={(value) => { setDraft((prior) => ({ ...prior, venue: value, instructions: value ? prior.instructions : "" })); setPanel(null); }} />}
    {panel === "access" && <Dialog title="Event access" onClose={() => setPanel(null)}>
      {(Object.keys(accessNames) as EventAccess[]).filter((value) => profile || value !== "only_me").map((value) => <Row key={value}
        title={accessNames[value]} detail={accessDetails[value]} mark={<Glyph icon={value === "public" ? Globe : value === "private" ? Lock : User} />}
        onClick={() => { set("access", value); setPanel(null); }} />)}
    </Dialog>}
    {panel === "meeting" && <Dialog title="Meeting link" onClose={() => setPanel(null)}>
      {linked && <><Notice icon={Video}>Save the event after removing the linked conference to choose a different meeting link.</Notice>
        <Row title={event?.conference?.name ?? "Chatterloop conference"} detail="Keep the linked conference" mark={<Glyph icon={Video} />}
          onClick={() => {
            setDraft((previous) => ({ ...previous, meeting: "attach", room: event?.conference ?? null }));
            setPanel(null);
          }} /></>}
      {meetings.filter(({ mode }) => !linked || mode === "none").map(({ mode, name, detail, icon }) =>
        <Row key={mode} title={name} detail={detail} mark={<Glyph icon={icon} />} onClick={() => chooseMeeting(mode)} />)}
    </Dialog>}
    {panel === "room" && <Dialog title="Choose a conference" onClose={() => setPanel(null)}>
      <Rooms onChoose={(room) => { set("room", room); setPanel(null); }} />
    </Dialog>}
    {panel === "audience" && <Dialog title="Feed audience" onClose={() => setPanel(null)}>
      <Row title="Connections" detail="Share with your connections." mark={<Glyph icon={Users} />}
        onClick={() => { set("announcement", "connections"); setPanel(null); }} />
      <Row title="Public" detail="Share with anyone who can view your profile." mark={<Glyph icon={Globe} />}
        onClick={() => { set("announcement", "public"); setPanel(null); }} />
    </Dialog>}
  </>;
}

