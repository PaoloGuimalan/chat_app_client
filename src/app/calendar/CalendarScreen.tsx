import { Fragment, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { calendarApi, eventError, eventHref, eventHttpStatus } from "./calendarApi";
import type { CalendarEvent, CalendarScope } from "./calendarApi";
import { addDays, addMonths, calendarMidnight, dateKey, dateLabel, dateParts, dateValue, eventRange, monthStart, weekStart } from "./calendarDates";
import { Button, EventAvatar, Filters, Glyph, Header, IconButton, Row } from "./calendarUi";

const views = [["month", "Month"], ["week", "Week"], ["agenda", "Agenda"]] as const;
const filters = [["all", "All events"], ["hosted", "Hosted"], ["joined", "Joined"], ["invitations", "Invitations"]] as const;
const eventKey = (event: CalendarEvent) => event.id + "/" + event.occurrence_id;
const dateHeading = { weekday: "long", month: "short", day: "numeric" } as const;

export interface CalendarIdentity { id: string; name: string; profile?: string | null; type: "user" | "page"; realmId?: string | null }

type Result = { key: string; events: CalendarEvent[]; error: string };
type CalendarDataSource = typeof calendarApi.list;

export function CalendarScreen({ identity, mobile, zone, checkingAccess = false, loadEvents = calendarApi.list }: {
  identity: CalendarIdentity;
  mobile: boolean;
  zone: string;
  checkingAccess?: boolean;
  loadEvents?: CalendarDataSource;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const [result, setResult] = useState<Result>();
  const [attempt, setAttempt] = useState(0);
  const today = dateValue(dateParts(new Date(), zone).day);
  const requestedDate = search.get("date");
  const validDate = requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) &&
    !Number.isNaN(dateValue(requestedDate).getTime()) && dateKey(dateValue(requestedDate)) === requestedDate;
  const date = validDate ? dateValue(requestedDate) : today;
  const view = views.find(([key]) => key === search.get("view"))?.[0] ?? "month";
  const scope: CalendarScope = filters.find(([key]) => key === search.get("scope"))?.[0] ?? "all";

  function select(key: string, value: string) {
    setSearch((prev) => {
      const next = new URLSearchParams(prev);
      next.set(key, value);
      return next;
    }, { replace: true });
  }

  const firstDay = monthStart(date);
  const firstCell = view === "agenda" ? firstDay : weekStart(view === "month" ? firstDay : date);
  const endOfMonth = monthStart(addMonths(firstDay, 1));
  const endDay = view === "week" ? addDays(firstCell, 7) : view === "month"
    ? addDays(endOfMonth, (7 - endOfMonth.getUTCDay()) % 7) : endOfMonth;
  const start = calendarMidnight(firstCell, zone);
  const end = calendarMidnight(endDay, zone);
  const rangeKey = [identity.id, start, end, scope, attempt].join(":");
  useEffect(() => {
    if (checkingAccess) return;
    const request = new AbortController();
    void loadEvents(start, end, scope, request.signal).then((events) => {
      if (!request.signal.aborted) setResult({ key: rangeKey, events, error: "" });
    }).catch((error) => {
      if (!request.signal.aborted) setResult({
        key: rangeKey, events: [],
        error: eventHttpStatus(error) === 404 ? "Calendar is unavailable." : eventError(error, "Couldn’t load events."),
      });
    });
    return () => request.abort();
  }, [checkingAccess, rangeKey, start, end, scope, loadEvents]);

  const active = result?.key === rangeKey ? result : undefined;
  const firstKey = dateKey(firstCell);
  const endKey = dateKey(endDay);
  const grouped = useMemo(() => {
    const byDay = new Map<string, CalendarEvent[]>();
    for (const event of active?.events ?? []) {
      const eventStart = dateParts(event.starts_at, zone).day;
      const eventEnd = dateParts(new Date(new Date(event.ends_at).getTime() - 1), zone).day;
      for (let day = dateValue(eventStart < firstKey ? firstKey : eventStart);
        dateKey(day) < endKey && dateKey(day) <= eventEnd; day = addDays(day, 1)) {
        const key = dateKey(day);
        const entries = byDay.get(key) ?? [];
        entries.push(event);
        byDay.set(key, entries);
      }
    }
    return byDay;
  }, [active, zone, firstKey, endKey]);

  const selected = dateKey(date);
  const cells = Array.from({ length: Math.round((+endDay - +firstCell) / 86_400_000) },
    (_, index) => addDays(firstCell, index));
  const goTo = (date: Date) => select("date", dateKey(date));
  const move = (step: number) => goTo(view === "week" ? addDays(date, step * 7) : addMonths(date, step));
  const returnTo = location.pathname + location.search;
  const open = (event: CalendarEvent) => navigate(eventHref(event.id, event.occurrence_id), { state: { calendarReturn: returnTo } });
  const create = () => navigate("/calendar/new?date=" + selected, { state: { calendarReturn: returnTo } });
  const onDate = grouped.get(selected) ?? [];
  const eventRows = (events: CalendarEvent[]) => <div className="ev-events-list">{events.map((event) => (
    <Row key={eventKey(event)} title={event.title} mark={<Glyph />} onClick={() => open(event)}
      detail={eventRange(event.starts_at, event.ends_at, zone) + " · " + event.host.name} />
  ))}</div>;
  const pending = checkingAccess || !active;
  const failure = active?.error;
  const placeholders = <div className="ev-loading-lines" aria-hidden="true"><i /><i /></div>;
  const dayPanel = <aside className="ev-surface ev-pad ev-daypanel">
    <h3 className="ev-subtitle">{dateLabel(date, dateHeading)}</h3>
    {pending ? placeholders : onDate.length ? eventRows(onDate) :
      !failure && <p className="ev-muted ev-empty-day">No events on this day.</p>}
  </aside>;

  function dayCell(day: Date, week = false) {
    const key = dateKey(day);
    const items = grouped.get(key) ?? [];
    return <button key={key} className={"ev-day" + (week || day.getUTCMonth() === date.getUTCMonth() ? "" : " ev-out") +
      (key === dateKey(today) ? " ev-today" : "")} type="button" onClick={() => goTo(day)} aria-pressed={key === selected}
      aria-label={dateLabel(day, { dateStyle: "full" }) + (items.length ? ", " + items.map(({ title }) => title).join(", ") : "")}>
      <span className="ev-number">{day.getUTCDate()}</span>
      <span className="ev-day-entries" aria-hidden="true">
        {items.slice(0, 2).map((event) => <Fragment key={eventKey(event)}>
          <span className="ev-cal-tag">{event.title}</span><span className="ev-dot" />
        </Fragment>)}
        {items.length > 2 && <span className="ev-cal-more">+{items.length - 2}</span>}
      </span>
    </button>;
  }

  function monthOrCompactWeek(week = false) {
    return <div className="ev-days ev-surface" aria-label={week ? "Week dates" : "Month dates"}>
      {cells.slice(0, 7).map((day) => <span key={dateKey(day)} className="ev-weekday">{dateLabel(day, { weekday: "short" })}</span>)}
      {cells.map((day) => dayCell(day, week))}
    </div>;
  }

  function weekTimeGrid() {
    const hours = new Set([8, 10, 12, 14, 16, 19, 20]);
    const entriesForHour = (date: Date, hour: number) => (grouped.get(dateKey(date)) ?? []).filter((event) => {
      const value = dateParts(event.starts_at, zone);
      return (value.day === dateKey(date) ? Number(value.time.slice(0, 2)) : 0) === hour;
    });
    for (const [day, events] of grouped) {
      for (const event of events) {
        const value = dateParts(event.starts_at, zone);
        hours.add(value.day === day ? Number(value.time.slice(0, 2)) : 0);
      }
    }
    const hourLabels = [...hours].sort((left, right) => left - right);
    const hourText = (hour: number) => dateLabel(new Date(Date.UTC(2026, 0, 1, hour)), { hour: "numeric" });
    if (mobile) return <div className="ev-stack">{monthOrCompactWeek(true)}
      <div className="ev-surface ev-pad">
        <h3 className="ev-subtitle">{dateLabel(date, dateHeading)}</h3>
        {hourLabels.map((hour) => <div className="ev-rule ev-agenda-day" key={hour}>
          <p className="ev-muted">{hourText(hour)}</p>{eventRows(entriesForHour(date, hour))}
        </div>)}
      </div>
    </div>;
    return <div className="ev-weekgrid ev-surface" aria-label="Week schedule">
      <div className="ev-weekday" />
      {cells.map((day) => <button key={dateKey(day)} type="button" className="ev-weekday"
        aria-pressed={dateKey(day) === selected} onClick={() => goTo(day)}>
        {dateLabel(day, { weekday: "short", day: "numeric" })}
      </button>)}
      {hourLabels.map((hour) => <Fragment key={hour}>
        <div className="ev-hour">{hourText(hour)}</div>
        {cells.map((day) => <div key={dateKey(day)}>{entriesForHour(day, hour).map((event) => (
          <button key={eventKey(event)} className="ev-weektag" type="button" onClick={() => open(event)}>
            {dateParts(event.starts_at, zone).time} · {event.title}
          </button>
        ))}</div>)}
      </Fragment>)}
    </div>;
  }

  function agenda() {
    if (pending) return <div className="ev-surface ev-pad">{placeholders}</div>;
    if (failure) return null;
    if (!grouped.size) return <div className="ev-surface ev-pad ev-stack"><Glyph />
      <h2 className="ev-title">No events to show</h2><p className="ev-muted">Events will appear here when you create one or join an event.</p>
    </div>;
    return <div className="ev-surface">{[...grouped.keys()].sort().map((day) => <section className="ev-agenda-day" key={day}>
      <h3 className="ev-subtitle">{dateLabel(dateValue(day), dateHeading)}</h3>{eventRows(grouped.get(day) ?? [])}
    </section>)}</div>;
  }

  const identityLine = <div className="ev-row ev-calendar-identity" aria-label="Active identity">
    <EventAvatar name={identity.name} profile={identity.profile} /><span>{identity.name}</span>
  </div>;
  const newEvent = <Button look="primary" icon={Plus} onClick={create} disabled={checkingAccess}>New event</Button>;
  return <>
    {mobile && <Header title="Calendar" onBack={() => navigate("/user")}>
      <div className="ev-actions">
        {newEvent}
        <span className="ev-calendar-header-avatar" role="img" aria-label={`Active identity: ${identity.name}`}>
          <EventAvatar name={identity.name} profile={identity.profile} />
        </span>
      </div>
    </Header>}
    <div className="ev-body">
      {!mobile && <div className="ev-page-heading"><h1>Calendar</h1><div className="ev-actions">{identityLine}{newEvent}</div></div>}
      <div className="ev-toolbar">
        <div className="ev-period">
          <Button look="quiet" onClick={() => goTo(today)}>Today</Button>
          <IconButton label="Previous period" icon={ChevronLeft} onClick={() => move(-1)} />
          <IconButton label="Next period" icon={ChevronRight} onClick={() => move(1)} />
          <h2>{dateLabel(date, { month: "long", year: "numeric" })}</h2>
        </div>
        <Filters values={views} current={view} label="Calendar view" select={(next) => select("view", next)} tabs />
      </div>
      <div className="ev-stack">
        <Filters values={filters} current={scope} label="Calendar filter" select={(next) => select("scope", next)} />
        <div className="ev-calendar-content" aria-busy={pending}>
          <div className="ev-loading-track" data-active={pending} aria-hidden="true" />
          {pending && <span className="ev-sr-only" role="status">Loading events</span>}
          {view === "agenda" ? agenda() : mobile && view === "week" ? weekTimeGrid() :
            <div className="ev-calendar-layout">{view === "month" ? monthOrCompactWeek() : weekTimeGrid()}{dayPanel}</div>}
          {failure && <div className="ev-feedback" role="alert">
            {failure}<Button look="soft" onClick={() => setAttempt((value) => value + 1)}>Try again</Button>
          </div>}
        </div>
      </div>
    </div>
  </>;
}
