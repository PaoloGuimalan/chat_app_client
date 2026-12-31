import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import envs from "@/reusables/hooks/env_configs";
import { firstPartyClient } from "@/reusables/hooks/requests";
import type { AuthenticationInterface, IEntityRef } from "@/reusables/vars/interfaces";
import type { Place } from "@/app/tabs/mapfeed/mapNavigation";

export const CALENDAR_PATH = "/calendar";
export type CalendarScope = "all" | "hosted" | "joined" | "invitations";
export type EventAccess = "public" | "private" | "only_me";
export type RepeatFrequency = "none" | "daily" | "weekly";
export type MeetingFormat = "in_person" | "online" | "hybrid";
export type ConferenceMode = "none" | "create" | "attach" | "external";
export type EventStatus = "upcoming" | "live" | "ended" | "canceled";
export type CommunityHostAs = "community" | "self";

export interface EventVenue {
  place_id: string | null;
  place: Place | null;
  latitude: number;
  longitude: number;
  label: string;
  address: string;
  instructions: string;
}

export interface EventHost {
  entity_id: string;
  realm_id: string | null;
  type: string;
  name: string;
  profile: string | null;
  is_verified?: boolean;
}

export type EventShareReference = { event_id: string; occurrence_id?: string | null };

export function eventShareReference(event: CalendarEvent): EventShareReference {
  return { event_id: event.id, occurrence_id: event.occurrence_id };
}

export interface CalendarEvent {
  id: string;
  occurrence_id: string | null;
  title: string;
  description: string | null;
  access: EventAccess;
  status: EventStatus;
  is_rescheduled?: boolean;
  joined: boolean;
  can_manage: boolean;
  attendance: "none" | "joined" | "invited" | "request_pending" | "invitation_declined";
  invite_id: string | null;
  can_join: boolean;
  can_request: boolean;
  can_leave?: boolean;
  starts_at: string;
  ends_at: string;
  time_zone: string;
  repeat_frequency: RepeatFrequency;
  repeat_weekdays: number[];
  meeting_format: MeetingFormat | null;
  host: EventHost;
  community?: EventHost | null;
  group?: EventHost | null;
  venue: EventVenue | null;
  conference?: { id: string; slug: string | null; name: string } | null;
  external_meeting_url?: string | null;
}

export function eventHostingRealm(event: CalendarEvent) {
  const parent = event.community ?? event.group;
  const host = event.host;
  return parent?.name && (host?.type === "user" || host?.type === "page") && parent.entity_id !== host.entity_id
    ? parent : null;
}

export interface VenueInput {
  place_id?: string;
  place_token?: string;
  map_item_id?: string;
  latitude?: number;
  longitude?: number;
  label?: string;
  address?: string;
  instructions?: string;
}

export interface VenueChoice {
  name: string;
  detail: string;
  latitude: number;
  longitude: number;
  input: VenueInput;
}

export function venueChoice(venue: EventVenue | null): VenueChoice | null {
  if (!venue) return null;
  const { latitude, longitude, label, address, place_id } = venue;
  return {
    name: label || venue.place?.name || "Dropped pin", detail: address || latitude.toFixed(5) + ", " + longitude.toFixed(5),
    latitude, longitude,
    input: { ...(place_id ? { place_id } : { latitude, longitude }), label, address },
  };
}

export const hostLabel = (type: string) => ({
  user: "Personal profile", page: "Active page", community: "Community", group: "Group chat",
})[type] ?? "Profile";

export interface EventInput {
  title: string;
  description?: string;
  access?: EventAccess;
  starts_local: string;
  ends_local: string;
  device_time_zone: string;
  repeat_frequency?: RepeatFrequency;
  repeat_weekdays?: number[];
  venue?: VenueInput | null;
  meeting_format?: MeetingFormat | null;
  external_meeting_url?: string | null;
  conference?: ConferenceMode;
  conference_id?: string;
  announcement_audience?: "public" | "connections" | null;
}

export interface EditableEvent extends CalendarEvent {
  starts_local: string;
  ends_local: string;
  announcement_audience: "public" | "connections" | null;
  parent_id: string | null;
}

export interface EventMember {
  member_id: string;
  entity: IEntityRef;
  role_name: string;
  can_remove?: boolean;
}

export interface EventActivity {
  id: string;
  type: "event_join_request" | "event_member_joined" | "event_updated";
  description: string;
  actor: IEntityRef | null;
  created_at: string;
  request_id: string | null;
  request_status: "pending" | "accepted" | "declined" | "revoked" | null;
}

export interface Page<T> { results: T[]; next: string | null; count: number }
export type ProfileEventScope = "all" | "hosted" | "joined";
export interface ProfileEvent {
  id: string;
  occurrence_id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  access: EventAccess;
  venue_label: string | null;
  relation: Exclude<ProfileEventScope, "all">;
}
export interface ProfileEventOwner { id: string; name: string; handle: string; profile: string | null; type: "user" | "page" | "community" }
export interface HostOption {
  id: string;
  entity_id: string;
  type: string;
  name: string;
  profile: string | null;
  host_as_options?: CommunityHostAs[];
  is_verified?: boolean;
  activeHostVerified?: boolean;
}
export interface InviteEntity {
  id: string;
  details: { name?: string; first_name?: string; last_name?: string; profile?: string } | null;
}
export interface EventInvite {
  id: string;
  kind: "invite" | "request";
  status: "pending" | "accepted" | "declined" | "revoked" | "for_approval" | "rejected";
  target_entity: InviteEntity | null;
  target_email: string | null;
  created_at: string;
}
export interface InvitePerson { entity_id: string; display_name: string; handle: string; profile?: string }

export function eventHref(eventId: string, occurrenceId?: string | null) {
  const path = "/events/" + encodeURIComponent(eventId);
  return occurrenceId ? path + "?" + new URLSearchParams({ occurrence: occurrenceId }).toString() : path;
}

const endpoint = (path = "") => envs.USER_SERVICE_API + "/api/events/" + path;
const encode = encodeURIComponent;
const eventResource = (id: string, slot?: string | null) =>
  encode(id) + "/" + (slot ? "occurrences/" + encode(slot) + "/" : "");

function options(signal?: AbortSignal) {
  return { signal, timeout: 15000, headers: { "x-access-token": localStorage.getItem("authtoken") } };
}

export const calendarApi = {
  async profileEvents(id: string, scope: ProfileEventScope, page: number, pageSize: number, signal: AbortSignal) {
    const { data } = await firstPartyClient.get<Page<ProfileEvent> & { owner: ProfileEventOwner }>(
      endpoint("profiles/" + encode(id) + "/"), { ...options(signal), params: { scope, page, page_size: pageSize } },
    );
    return data;
  },
  async list(start: string, end: string, scope: CalendarScope = "all", signal?: AbortSignal) {
    const { data } = await firstPartyClient.get<{ results: CalendarEvent[] }>(
      endpoint(), { ...options(signal), params: { start, end, scope } },
    );
    return data.results;
  },
  async detail(id: string, slot?: string | null, signal?: AbortSignal) {
    const { data } = await firstPartyClient.get<CalendarEvent>(endpoint(eventResource(id, slot)), options(signal));
    return data;
  },
  async editData(id: string, signal: AbortSignal) {
    const { data } = await firstPartyClient.get<EditableEvent>(endpoint(eventResource(id)),
      { ...options(signal), params: { edit: 1 } });
    return data;
  },
  async venueZone(deviceTimeZone: string, venue: { latitude: number; longitude: number }, signal: AbortSignal) {
    const { data } = await firstPartyClient.get<{ time_zone: string }>(endpoint("time-zone/"), {
      ...options(signal), params: { device_time_zone: deviceTimeZone, latitude: venue.latitude, longitude: venue.longitude },
    });
    return data.time_zone;
  },
  async hosts(q: string, page: number, signal: AbortSignal) {
    const { data } = await firstPartyClient.get<Page<HostOption> & { active_host_is_verified?: boolean }>(endpoint("hosts/"),
      { ...options(signal), params: { q, page, page_size: 20 } });
    return {
      ...data,
      results: data.results.map((host) => ({ ...host, activeHostVerified: data.active_host_is_verified })),
    };
  },
  async create(fields: EventInput & { creation_key: string; parent_id?: string | null; host_as?: CommunityHostAs }) {
    const { data } = await firstPartyClient.post<CalendarEvent>(endpoint(), fields, options());
    return data;
  },
  async update(id: string, slot: string | null, fields: Partial<EventInput> & { canceled?: boolean }) {
    const { data } = await firstPartyClient.patch<CalendarEvent>(endpoint(eventResource(id, slot)), fields, options());
    return data;
  },
  async cancel(id: string, slot?: string | null) {
    if (slot) return calendarApi.update(id, slot, { canceled: true });
    const { data } = await firstPartyClient.delete<CalendarEvent>(endpoint(eventResource(id)), options());
    return data;
  },
  async participate(id: string, action: "join" | "request" | "leave") {
    await firstPartyClient.post(endpoint(eventResource(id) + "participation/"), { action }, options());
  },
  async members(id: string, search: string, page: number, signal: AbortSignal) {
    const { data } = await firstPartyClient.get<Page<EventMember>>(endpoint(eventResource(id) + "members/"), {
      ...options(signal), params: { search, page, page_size: 20 },
    });
    return data;
  },
  async removeMember(id: string, memberId: string) {
    await firstPartyClient.delete(endpoint(eventResource(id) + "members/" + encodeURIComponent(memberId) + "/"), options());
  },
  async notifications(id: string, page: number, signal: AbortSignal) {
    const { data } = await firstPartyClient.get<Page<EventActivity> & { activity_revision: number }>(
      endpoint(eventResource(id) + "notifications/"), { ...options(signal), params: { page, page_size: 20 } },
    );
    return data;
  },
  async acknowledgeNotifications(id: string, activityRevision: number, ids: string[], signal: AbortSignal) {
    await firstPartyClient.post(endpoint(eventResource(id) + "notifications/"), {
      activity_revision: activityRevision, notification_ids: ids,
    }, options(signal));
  },
  async invites(id: string, kind: EventInvite["kind"], status: string | undefined, page: number, signal: AbortSignal, targetId?: string) {
    const { data } = await firstPartyClient.get<Page<EventInvite>>(endpoint(eventResource(id) + "invites/"),
      { ...options(signal), params: { kind, status, page, page_size: 20, target_id: targetId } });
    return data;
  },
  async invite(id: string, person: string) {
    await firstPartyClient.post(endpoint(eventResource(id) + "invites/"), { target_entity_id: person }, options());
  },
  async decide(id: string, invite: string, action: "accepted" | "declined" | "revoked") {
    await firstPartyClient.patch(endpoint(eventResource(id) + "invites/" + encode(invite) + "/"), { action }, options());
  },
  async people(q: string, page: number, signal: AbortSignal) {
    const { data } = await firstPartyClient.get<Page<InvitePerson>>(
      envs.USER_SERVICE_API + "/api/entity/search/v2/people/" + encode(q) + "/",
      { ...options(signal), params: { page, page_size: 15 } },
    );
    return data;
  },
};

export function eventError(error: unknown, fallback: string): string {
  const data = (error as { response?: { data?: unknown } })?.response?.data;
  function first(value: unknown): string {
    if (typeof value === "string") return value;
    if (!value || typeof value !== "object") return "";
    return Object.values(value).map(first).find(Boolean) ?? "";
  }
  return first(data) || fallback;
}

export const eventHttpStatus = (error: unknown) =>
  (error as { response?: { status?: number } })?.response?.status;

type Availability = "checking" | "enabled" | "disabled" | "error";
let probe: { entity: string; expires: number; result: Promise<Availability> } | undefined;

export function probeCalendar(entity: string, fresh = false) {
  if (!fresh && probe?.entity === entity && probe.expires > Date.now()) return probe.result;
  const start = new Date();
  const end = new Date(start.getTime() + 1000);
  const result = calendarApi.list(start.toISOString(), end.toISOString()).then<Availability, Availability>(
    () => "enabled", (error) => eventHttpStatus(error) === 404 ? "disabled" : "error",
  );
  const request = { entity, expires: Date.now() + 60_000, result };
  probe = request;
  void result.then((state) => { if (state === "error" && probe === request) probe = undefined; });
  return result;
}

export function useCalendarAvailability(enabled = true) {
  const entity = useSelector(({ authentication }: { authentication: AuthenticationInterface }) =>
    authentication.auth ? authentication.active_entity_context?.id || authentication.user.entity_id : "");
  const [state, setState] = useState<{ entity: string; availability: Availability }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!entity || !enabled) return;
    let current = true;
    void probeCalendar(entity).then((availability) => { if (current) setState({ entity, availability }); });
    return () => { current = false; };
  }, [entity, attempt, enabled]);
  return {
    availability: state && state.entity === entity ? state.availability : "checking",
    retry: () => { setState(undefined); setAttempt((prior) => prior + 1); },
  };
}
