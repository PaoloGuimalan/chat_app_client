import { useCallback, useState } from "react";
import { Avatar, Btn, Card, Icon } from "@/reusables/design";
import type { IEntityRef } from "@/reusables/vars/interfaces";
import { timeSince } from "@/reusables/hooks/reusable";
import { calendarApi, eventError, type EventMember } from "./calendarApi";
import { Button, Dialog, EventAvatar, PickerFeedback, SearchField } from "./calendarUi";
import { usePickerPage } from "./usePickerPage";
import "@/styles/community-notifications.css";

function entityName(entity: IEntityRef | null) {
  const details = entity?.details;
  return details?.name || [details?.first_name, details?.last_name].filter(Boolean).join(" ") || details?.username || "Chatterloop user";
}

export function EventMembers({ eventId }: { eventId: string }) {
  const [query, setQuery] = useState("");
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<EventMember | null>(null);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback((search: string, page: number, signal: AbortSignal) =>
    calendarApi.members(eventId, search, page, signal), [eventId]);
  const list = usePickerPage(load, query.trim(), true, revision);
  async function remove(member: EventMember) {
    setRemoving(true);
    setError("");
    try {
      await calendarApi.removeMember(eventId, member.member_id);
      setSelected(null);
      setRevision((value) => value + 1);
    } catch (failure) {
      setError(eventError(failure, "Couldn't remove this member."));
    } finally {
      setRemoving(false);
    }
  }
  return <section className="ev-surface ev-pad ev-stack ev-invite-view" aria-label="Members">
    <h2 className="ev-title">Members</h2>
    <SearchField label="Search members" value={query} onChange={setQuery} />
    {list.results.map((member) => {
      const name = entityName(member.entity);
      return <div className="ev-row ev-invite-history-row" key={member.member_id}>
        <EventAvatar name={name} profile={member.entity.details?.profile} />
        <div className="ev-spacer"><strong>{name}</strong><p className="ev-muted">{member.role_name}</p></div>
        {member.can_remove && <Button look="quiet" onClick={() => { setError(""); setSelected(member); }}>Remove</Button>}
      </div>;
    })}
    {!list.loading && !list.error && !list.results.length && <p className="ev-muted">No members found.</p>}
    <PickerFeedback {...list} />
    {selected && <Dialog title="Remove member" onClose={() => { if (!removing) setSelected(null); }}>
      <p>Remove {entityName(selected.entity)} from this event?</p>
      {error && <p className="ev-feedback" role="alert">{error}</p>}
      <div className="ev-actions ev-end">
        <Button disabled={removing} onClick={() => setSelected(null)}>Cancel</Button>
        <Button look="danger" disabled={removing} onClick={() => void remove(selected)}>{removing ? "Removing…" : "Remove"}</Button>
      </div>
    </Dialog>}
  </section>;
}

const statuses = { pending: "Pending", accepted: "Approved", declined: "Declined", revoked: "Withdrawn" };

export function EventNotifications({ eventId, revision, onReview }: {
  eventId: string; revision: number; onReview: (id: string) => void;
}) {
  const load = useCallback(async (_: string, page: number, signal: AbortSignal) => {
    const result = await calendarApi.notifications(eventId, page, signal);
    if (result.results.length && Number.isInteger(result.activity_revision) && !signal.aborted) {
      void calendarApi.acknowledgeNotifications(eventId, result.activity_revision, result.results.map(row => row.id), signal).catch(() => {});
    }
    return result;
  }, [eventId]);
  const list = usePickerPage(load, "", true, revision);
  return <section className="cl-community-notifications ev-invite-view" aria-label="Event notifications">
    <header className="cl-community-notifications__heading">
      <h2 className="ev-title">Notifications</h2>
      <p>Join requests, new members, and event updates.</p>
    </header>
    <Card pad={0} className="cl-community-notifications__list">
      {list.results.map((row) => {
        const name = entityName(row.actor);
        const request = row.type === "event_join_request";
        const description = row.description.startsWith(name) ? row.description.slice(name.length) : null;
        return <article className="cl-community-notifications__row" key={row.id}>
          <Avatar entityId={row.actor?.id} kind={row.actor?.type} name={name} src={row.actor?.details?.profile} size={40} />
          <div className="cl-community-notifications__content">
            <p>{description === null ? row.description : <><strong>{name}</strong>{description}</>}</p>
            <div className="cl-community-notifications__meta">
              <Icon n={row.type === "event_updated" ? "event" : "person_add"} s={14} />
              <time dateTime={row.created_at}>{timeSince(row.created_at)}</time>
              {request && row.request_status && <span className="cl-community-notifications__status">{statuses[row.request_status]}</span>}
            </div>
            {request && row.request_status === "pending" && row.request_id &&
              <Btn size="sm" variant="soft" onClick={() => onReview(row.request_id!)}>Review request</Btn>}
          </div>
        </article>;
      })}
      {!list.loading && !list.error && !list.results.length && <div className="ev-pad ev-muted">No event notifications yet.</div>}
    </Card>
    <PickerFeedback {...list} />
  </section>;
}

