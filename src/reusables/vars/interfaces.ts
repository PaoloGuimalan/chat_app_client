/* eslint-disable @typescript-eslint/no-explicit-any */
import { ReactNode } from "react";
import PeerService from "../hooks/peer";

export interface AuthenticationInterface {
  auth: boolean | null;
  user: {
    id: string;
    userID: string;
    username: string;
    fullName: {
      firstName: string;
      middleName: string;
      lastName: string;
    };
    birthdate: {
      month: string;
      day: string;
      year: string;
    } | null;
    email: string;
    gender: string | null;
    isActivated: boolean | null;
    isVerified: boolean | null;
    // Settings > Data & Privacy. Hydrated from the usertoken on login and on
    // every session restore, so it survives a reload.
    isPrivate: boolean | null;
    isComplete: boolean;
    pendingConsents: { document_type: string; version: string }[];
    entity_id: string;
    profile: string;
    coverphoto: string;
  };
  active_entity_context: {
    id: string;
    is_switched: boolean;
    personal_entity_id: string;
    entity_type: "user" | "realm";
    realm_type: string | null;
    realm_id: string | null;
    name: string | null;
    slug: string | null;
    profile: string | null;
  };
  allowed_modules: string[];
}

export interface IUserInterface {
  _id: string;
  userID: string;
  fullName: {
    firstName: string;
    middleName: string;
    lastName: string;
  };
  email?: string;
  isActivated?: boolean | null;
  isVerified?: boolean | null;
  profile: string;
  coverphoto?: string;
}

export interface ProfileUserInfoInterface {
  id: string;
  entityID: string;
  /**
   * The HANDLE, despite the name - the server sends `"userID": user.username`
   * (user_service views.py GetProfileInfo). There is no `username` key in this
   * payload; `id` is the account pk. Anything rendering "@..." reads this.
   */
  userID: string;
  fullname: {
    firstName: string;
    middleName: string;
    lastName: string;
  };
  birthdate: {
    month: string;
    day: string;
    year: string;
  } | null;
  connection: {
    connection_id: string | null;
    is_connection_present: boolean | null;
    is_connection_handshaked: boolean | null;
    is_user_connection_initiator: boolean | null;
  };
  connectionStats?: {
    connectionCount: number;
    followerCount: number;
    mutualConnectionCount: number | null;
  } | null;
  // Following is entity->entity, so a person can be followed like a page.
  is_follower?: boolean;
  // A follow of a PRIVATE profile lands pending until its owner approves it.
  // Mutually exclusive with is_follower - the pair is what distinguishes
  // Follow / Requested / Following on the button.
  is_follow_pending?: boolean;
  profile: string;
  coverphoto: string;
  gender: string | null;
  email: string;
  dateCreated: {
    date: string;
    time: string;
  };
  isActivated: boolean;
  isVerified: boolean;
  isBadged: boolean;
  isPrivate: boolean | null;
  canView: boolean | null;
}

export interface IRealmBasicInfo {
  id: string;
  realm_id: string;
  name: string;
  profile: string;
  cover_photo: string | null;
  description: string | null;
  email: string | null;
  slug: string | null;
  type: string;
  is_active: boolean;
  is_private: boolean;
  is_verified: boolean;
  created_by: string;
  parent: IRealmBasicInfo | null;
}

/**
 * A bot's profile.
 *
 * Structurally the realm payload - /api/user/auth/<handle>/ maps a bot onto
 * that shape server-side so one endpoint serves all three kinds - but named
 * separately because the bot screen reads it, and calling that variable
 * `realmInfo` inside a bot component is a lie the next reader has to decode.
 *
 * `type` is always "bot", `can_connect` always false, and cover_photo /
 * members / roles are always empty: a bot has no cover to set, no membership
 * of its own, and nothing to accept a contact request with.
 */
export type IBotProfileInfo = IRealmProfileInfo;

export interface IRealmProfileInfo {
  capabilities?: import('./realmApprovals').RealmCapabilities;
  features?: import('./realmApprovals').RealmFeatures;
  my_role_name?: string | null;
  my_role_code?: string | null;
  request_pending?: boolean;
  cover_photo: string | null;
  created_by: string;
  description: string | null;
  email: string | null;
  id: string;
  entity: string;
  is_active: boolean;
  is_private: boolean;
  is_verified: boolean;
  name: string;
  parent: IRealmBasicInfo | null;
  profile: string | null;
  realm_id: string;
  slug: string | null;
  type: string;
  is_admin: boolean;
  /**
   * MY role in this realm: "owner" | "admin" | "moderator" | "member", or
   * null when I am not a member. Distinct from is_admin, which is true for
   * owner AND admin alike - the rules that matter here (who may remove or
   * re-role a fellow admin, who may transfer ownership, who is blocked from
   * leaving) all turn on exactly that distinction.
   *
   * Optional because only the realm endpoints that apply my_role_annotation
   * send it; anything else leaves it undefined rather than wrong.
   */
  my_role?: string | null;
  my_role_id?: number | null;
  is_member: boolean;
  followers_count: number;
  members: number;
  /**
   * Whether this profile can be sent a contact request. Only BOTS send it, and
   * only ever as false: a bot has no session to see a request in and no accept
   * endpoint to call, so one would sit pending forever.
   *
   * Absent on realms, which are all connectable - so read it as `!== false`
   * rather than truthy, and nothing needs a migration.
   */
  can_connect?: boolean;
  can_follow?: boolean;
  is_follower: boolean;
  // A Connection is entity<->entity, so a page can be a contact too. Mirrors
  // the `connection` block the user profile returns.
  connection?: {
    connection_id: string | null;
    is_connection_present: boolean | null;
    is_connection_handshaked: boolean | null;
    is_user_connection_initiator: boolean | null;
  };
}

export type CommunityInviteKind = "invite" | "request";
export type CommunityInviteStatus =
  | "for_approval"
  | "rejected"
  | "pending"
  | "accepted"
  | "declined"
  | "revoked";

export interface CommunityInvite {
  realm?: string;
  realm_name?: string;
  inviter?: IEntityRef | null;
  target_entity?: IEntityRef | null;
  role_id?: number | null;
  role_name?: string | null;
  role_code?: string | null;
  id: string;
  realm_id: string;
  realm_type: string;
  kind: CommunityInviteKind;
  status: CommunityInviteStatus;
  target_email: string;
  target_user_id: string | null;
  accepted_by_user_id: string | null;
  invite_token: string;
  created_by: string;
  created_at: string;
  resolved_at: string | null;
}

export interface ProfilePostState {
  posts: any[];
  totalposts: number;
}

export interface UsersInConversation {
  userID: string;
  _id: any;
}

export interface ConversationDetails {
  _id: any;
  serverID?: string;
  groupID: string;
  groupName: string;
  profile?: string;
  dateCreated: { date: string; time: string };
  createdBy: string;
  type: string;
  privacy?: boolean;
  is_admin?: boolean;
  __v: number;
}

export interface UserWithInfoConversationInterface {
  _id: any;
  entityID: any;
  userID: string;
  fullname: {
    firstName: string;
    middleName: string;
    lastName: string;
  };
  profile?: string;
  isActivated: boolean;
  /**
   * The display BADGE - an account's is_badged or a realm's is_verified,
   * normalised server-side by formatConnectionData. NOT the account's
   * email-verified flag.
   */
  isVerified: boolean;
  /** "user" | "realm". Absent on payloads that predate it. */
  entityType?: string | null;
  /** "page" | "server" | ... Absent when this member is a person. */
  realmType?: string | null;
  __v: 0;
}

/** What /m/conversationfiles can be filtered by - one per info-modal tab. */
export type ConversationFileKind = "image" | "video" | "audio" | "file";

/** One file shared in a conversation, from /m/conversationfiles. */
export interface ConversationFileItem {
  messageID: string;
  /** Entity id of whoever sent it. */
  sender: string;
  kind: ConversationFileKind;
  /** The message's messageType - "image", or a real mime type. */
  mimeType: string;
  /** The stored value - the file's URL. Show the file through `attachment`. */
  content: string;
  /** Name, type, size - see app/tabs/messenger/partials/fileMessage.ts. */
  attachment?:
    | import("@/app/tabs/messenger/partials/fileMessage").MessageAttachment
    | null;
  /** ISO date the message was sent. */
  sentAt: string;
}

export interface ConversationFilesPage {
  items: ConversationFileItem[];
  /** Hand back for the next page; null when there is nothing older. */
  nextCursor: string | null;
}

export interface ConversationInfoInterface {
  capabilities?: import('./realmApprovals').RealmCapabilities;
  _id: any;
  contactID: string;
  actionBy: string;
  actionDate: { date: string; time: string };
  is_admin: boolean;
  status: boolean;
  type: string;
  users: UsersInConversation[];
  __v: any;
  conversationInfo?: ConversationDetails;
  usersWithInfo: UserWithInfoConversationInterface[];
  chatHistory: {
    _id: string;
    conversationID: string;
    userID: string;
    cleared_at: string | null;
    isArchived: boolean;
    isRestricted: boolean;
  } | null;
}

export interface RemoteStreams {
  userID: string;
  peer?: typeof PeerService;
  mediastreamid: string;
  stream: MediaStreamTrack | any;
}

export interface ChannelMembersInterface {
  userID: string;
}

interface MessagesUnreadInterface {
  unread: number;
}

export interface ChannelsListInterface {
  _id: string;
  serverID: string;
  groupID: string;
  groupName: string;
  profile: string;
  dateCreated: {
    date: string;
    time: string;
  };
  createdBy: string;
  type: string;
  privacy: boolean;
  messages: MessagesUnreadInterface[];
}

export interface ServerUsersWithInfo {
  /** The account/realm/bot row's own pk - `COALESCE(u.id, r.id, b.id)`. */
  _id: string;
  /**
   * The ENTITY id - `p.id` in the member query (routes/serverrts/index.js).
   * It was always on the wire and simply missing from this interface, so the
   * member lists had no typed way to ask for presence and went without a dot.
   */
  entityID?: string | null;
  userID: string;
  fullname: {
    firstName: string;
    middleName: string;
    lastName: string;
  };
  profile: string;
  /** "user" | "realm" | "bot", from GetServerMembers. */
  entityType?: string | null;
  /** "page" | "server" | ... for a realm member; absent for a person. */
  realmType?: string | null;
  /** The display BADGE - an account's is_badged or a realm's is_verified,
   *  normalised server-side. Never true for a bot. */
  isVerified?: boolean;
}

export interface ServerChannelsListInterface {
  capabilities?: import('./realmApprovals').RealmCapabilities;
  _id: string;
  serverID: string;
  serverName: string;
  profile: string;
  dateCreated: {
    date: string;
    time: string;
  };
  members: ChannelMembersInterface[];
  createdBy: string;
  privacy: boolean;
  is_admin: boolean;
  /**
   * Whether I may create channels here - the same permission check
   * /u/createchannel applies (realm.channel.create), so the create button
   * only appears for people that route will accept. Absent from servers
   * that predate it; fall back to is_admin, which matches the default roles.
   */
  can_create_channel?: boolean;
  channels: ChannelsListInterface[];
  usersWithInfo: ServerUsersWithInfo[];
}

// POST DATA INTERFACE

export interface ITagging {
  post_tag_id: string;
  entity: IFlexibleEntity; // Reuses the flexible, type-agnostic entity structure
  post: string; // The post ID string reference
}

export interface IReference {
  reference_id: string;
  reference: string;
  caption: string;
  reference_media_type: string;
  reference_name: string | null;
  post: string;
}

export interface IMapInfo {
  map_view_id: string;
  status: boolean;
  is_stationary: boolean;
  post: string;
}

export interface IPreviewCount {
  count: number;
  emoji: string;
}

export interface IActivityCounts {
  count_type: string;
  count: number;
}

export interface IPostScore {
  id: number;
  affinity_score: number;
  content_type_weight: number;
  recent_update_boost: number;
  likes_count: number;
  comments_count: number;
  shares_count: number;
  ranking_score: number;
  post: string;
}

export interface IAuthorRealm {
  id: string;
  realm_id: string;
  name: string;
  profile: string;
  type: string;
  is_verified: true;
  slug: string;
}

export interface ICommunityMetadata {
  capabilities?: import("./realmApprovals").RealmCapabilities;
  realm_id: string;
  entity_id: string;
  name: string;
  slug: string | null;
  profile: string;
  is_private: boolean;
  is_member: boolean;
  is_verified?: boolean;
}

export interface IPost {
  event?: import("@/app/calendar/calendarApi").CalendarEvent | null;
  approval?: import('./realmApprovals').ApprovalState;
  read_only?: boolean;
  can_archive?: boolean;
  post_id: string;
  updated_at?: string | null;
  is_edited?: boolean;
  tagging: ITagging[];
  references: IReference[];
  map_info: IMapInfo | null;
  preview: IPreviewCount[];
  entity_reaction: string | null;
  entity: IFlexibleEntity | null;
  is_anonymous?: boolean;
  is_owner?: boolean;
  community?: ICommunityMetadata | null;
  entity_reaction_is_anonymous?: boolean | null;
  score: IPostScore;
  is_saved: boolean;
  /** The save total is included with Scenes. */
  saves_count?: number;
  is_shared: boolean;
  file_type: string;
  caption: string;
  content_type: string;
  is_tagged: boolean;
  privacy_status: string;
  is_sponsored: boolean;
  is_live: boolean;
  is_archived: boolean;
  on_feed: string;
  /** Moments and thoughts: when they stop being live. Null for feed posts. */
  expires_at?: string | null;
  /**
   * Kind-specific settings: a thought's `mood`, a moment's `allow_replies`;
   * and for a Scene or a Moment encoded in an editor, what it was
   * made from, whether it has sound, its poster (the still every tile shows)
   * and its length. See IMomentMediaDetails.
   */
  details?:
    | ({ mood?: ThoughtMood; allow_replies?: boolean } & IMomentMediaDetails)
    | null;
  /** Moment endpoints only: whether the viewer has watched it. */
  seen?: boolean;
  /** Moments only: see ISharedPreview. */
  shared_preview?: ISharedPreview | null;
  date_posted: string;
  from_system: boolean;
  deleted_at: string | null | boolean;
  deleted_by: string | null | boolean;
  /** SerializerMethodField from newsfeed/serializers.py, see useLinkPreview's LinkPreviewData */
  link_preview?: any | null;
  /**
   * Why this post is in the viewer's feed, for the caption above the card.
   *
   * Set only by the newsfeed endpoint, and only when there is something worth
   * saying: `fanout` - "you follow the author" - is deliberately sent as null,
   * as is a reason whose entity no longer resolves. Every other surface that
   * returns a post (profile, search, preview) sends null too, because the
   * reason belongs to the feed ROW rather than to the post.
   */
  feed_reason?: IFeedReason | null;
}

/** See newsfeed/models.py NewsfeedIndex - `type` is the reason, `entity` is who caused it. */
export interface IFeedReason {
  /** "comment" today; unknown values are ignored rather than rendered raw. */
  type: string;
  entity: IFlexibleEntity;
}

export interface IFlexibleEntity {
  id: string;
  type: string; // "user", "realm", "group", etc.
  details: IFlexibleEntityDetails;
}

// Unified, completely flat and flexible signature
export interface IFlexibleEntityDetails {
  id: string;
  profile: string;
  is_active: boolean;

  // User specific fields (optional)
  username?: string;
  first_name?: string;
  last_name?: string;
  middle_name?: string;
  gender?: string;
  is_badged?: boolean;
  is_verified?: boolean;

  // Realm specific fields (optional)
  realm_id?: string;
  name?: string;

  // Index signature: Allows ANY future backend field string without crashing!
  [key: string]: any;
}

// ==========================================
// SUPPORTING DATA SUB-INTERFACES
// ==========================================

export interface IReference {
  reference_id: string;
  reference: string;
  caption: string;
  reference_media_type: string;
  reference_name: string | null;
  post: string;
}

export interface IPostScore {
  id: number;
  affinity_score: number;
  content_type_weight: number;
  recent_update_boost: number;
  likes_count: number;
  comments_count: number;
  shares_count: number;
  ranking_score: number;
  post: string;
}

// Placeholder placeholders to prevent import issues
export interface IMapInfo {}
export interface IPreviewCount {}

//POST DATA INTERFACE END

export interface Birthdate {
  month: string;
  day: string;
  year: string;
}

export interface Fullname {
  firstName: string;
  middleName: string;
  lastName: string;
}

export interface IUserContactPreview {
  id: string;
  username: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  profile: string;
  gender: string;
  is_badged: boolean;
}

export interface IRealmMember {
  role_name?: string;
  role_code?: string;
  entity: IFlexibleEntity;
  added_by: {
    id: string;
    type: string;
    details: IUserContactPreview;
  };
  date_joined: string;
  member_id: string;
  nickname: string | null;
  realm: string;
  role: string;
  role_id?: number;
}

export interface IRealmFollower {
  follower: {
    id: string;
    type: string;
    details: IUserContactPreview;
  };
  realm_id: string;
  follow_id: string;
  created_at: string;
}

export interface IContact {
  id: string;
  action_by: {
    id: string;
    type: string;
    details: IUserContactPreview;
  };
  involved_entity: {
    id: string;
    type: string;
    details: IUserContactPreview;
  };
  connection_id: string;
  nickname: string | null;
  status: boolean;
  action_date: string; // or Date if you prefer
  type: string;
}

// Search v2 - normalized result from /api/entity/search, unifying users and
// realms/pages. entity_id is what post tagging submits; display_name/handle
// are precomputed server-side so the UI renders both kinds identically.
export interface EntitySearchResult {
  entity_id: string;
  // "bot" is in the ENDPOINT's default set, not opt-in - a bot nobody can find
  // is a bot nobody can add to a group or start a conversation with. Callers
  // that only want people pass `types` explicitly.
  type: "user" | "realm" | "bot";
  display_name: string;
  handle: string;
  profile: string | null;
  is_verified: boolean;
  realm_type: string | null;
  // Connection state. Only meaningful for `type === "user"` - realms are not
  // connection targets from search, so `id` is null and the flags are false.
  // `id` is the Account id, which is what the contact request endpoints
  // address (they take an account id, not an entity_id).
  //
  // Optional because callers that synthesize an entry locally (e.g. post
  // tagging auto-tagging the profile owner) have no connection context; only
  // the search endpoint populates them.
  id?: string | null;
  has_connection?: boolean;
  connection_accomplished?: boolean;
  connection_id?: string | null;
  is_action_by_entity?: boolean;
}

// Search v2 section endpoints (redesigned Search page). Each section has
// its own paginated endpoint; the overview endpoint settles all three
// previews in one call. Shapes mirror entity/search_views.py +
// newsfeed/services/post_search.py exactly.
export interface SearchPersonResult {
  entity_id: string;
  type: "user";
  display_name: string;
  handle: string;
  profile: string | null;
  is_verified: boolean;
  mutual_count: number;
  is_followed: boolean;
  // Follow of a PRIVATE profile, awaiting their approval. Mutually exclusive
  // with is_followed - the pair drives Follow / Requested / Following.
  is_follow_pending: boolean;
  // Connection-state keys kept for parity with EntitySearchResult so the
  // cards can deep-link into contact flows later.
  id: string | null;
  has_connection: boolean;
  connection_accomplished: boolean;
  connection_id: string | null;
  is_action_by_entity: boolean;
}

export interface SearchRealmResult {
  is_private?: boolean;
  request_pending?: boolean;
  entity_id: string;
  type: "realm";
  display_name: string;
  handle: string;
  profile: string | null;
  is_verified: boolean;
  realm_type: string; // "page" | "server" | "group" | ...
  members_count: number;
  followers_count: number;
  is_follower: boolean;
  is_member: boolean;
  id: string;
}

// Bots are the third entity kind. The first eleven fields are deliberately
// identical to what entity/search_views.normalize_bot() emits AND to what
// GET /api/bot/<handle>/ returns, so one card renders a search hit and a
// profile header alike.
export interface SearchBotResult {
  entity_id: string;
  type: "bot";
  display_name: string;
  handle: string;
  profile: string | null;
  // A bot's own verification badge - distinct from an account's
  // email-confirmation gate and a realm's page-verification flow.
  is_verified: boolean;
  // What the bot is for. People and realms have no equivalent one-liner, but a
  // bot without one is indistinguishable from any other bot.
  description: string;
  followers_count: number;
  is_followed: boolean;
  // Always false - a bot has no privacy gate, so a follow is never pending.
  // Present so one card can read the same keys for any entity kind.
  is_follow_pending: false;
  id: string | null;
}

export interface SearchPostResult {
  post_id: string;
  caption: string;
  content_type: string;
  file_type: string;
  date_posted: string | null;
  likes_count: number;
  comments_count: number;
  is_anonymous?: boolean;
  is_owner?: boolean;
  community?: ICommunityMetadata | null;
  author: {
    entity_id: string;
    type: "user" | "realm";
    display_name: string;
    handle: string;
    profile: string | null;
    is_verified: boolean;
  } | null;
}

export interface SearchOverviewSection<T> {
  has_more: boolean;
  results: T[];
}

export interface SearchOverview {
  people: SearchOverviewSection<SearchPersonResult>;
  realms: SearchOverviewSection<SearchRealmResult>;
  // The endpoint has always returned this section; the client simply discarded
  // it, which is why bots were unfindable despite being fully searchable.
  bots: SearchOverviewSection<SearchBotResult>;
  posts: SearchOverviewSection<SearchPostResult>;
}

// Network v2 - sectioned Contacts page. One normalized row shape for BOTH
// kinds of counterpart (people and pages), mirroring what
// entity/network_views.normalize_network_entity() emits, plus per-section
// extras that are only populated by their own section.
export interface NetworkEntityResult {
  entity_id: string;
  // "bot" appears in FOLLOWING. A bot cannot hold a connection, so it never
  // appears in connections or follow requests - and it can follow nothing, so
  // it never appears in followers either.
  type: "user" | "realm" | "bot";
  display_name: string;
  handle: string;
  profile: string | null;
  is_verified: boolean;
  /** Account pk for users, Realm pk for realms. */
  id: string;
  /** Realms only. */
  realm_type?: string;
  /** Bots only - the one-liner saying what the bot is for. */
  description?: string;
  /**
   * Bots only, and always false. A bot cannot accept a contact request, so a
   * card must not offer one. Sent by the server rather than inferred from
   * `type` so the reason lives in one place.
   */
  can_connect?: boolean;
  /**
   * Realms only. A group's conversationID IS its realm_id, so this is what
   * the groups rail routes to for /messages/<id>.
   */
  realm_id?: string;
  // --- connections only ---
  /** What the message button routes to: /messages/<connection_id>. */
  connection_id?: string;
  mutual_count?: number;
  // --- followers only: drives Follow back / Following ---
  is_followed_back?: boolean;
  // --- following only: always true, so the button is always Unfollow ---
  is_followed?: boolean;
}

export interface NetworkOverviewSection<T> {
  has_more: boolean;
  total: number;
  results: T[];
}

/** The graph sections served by /api/entity/network/* (Django). */
export type NetworkSectionKey = "connections" | "followers" | "following";

/** Those three plus the group rail, which comes from Node instead. */
export type ContactsSectionKey = NetworkSectionKey | "groups";

export interface NetworkOverview {
  connections: NetworkOverviewSection<NetworkEntityResult>;
  followers: NetworkOverviewSection<NetworkEntityResult>;
  following: NetworkOverviewSection<NetworkEntityResult>;
}

// Group chat shortcut from GET /m/v2/group-shortcuts (Node/Mongo). These are
// conversations the entity is actually in - strictly conversationType
// "group", ordered by most recent activity.
export interface GroupShortcut {
  kind: "group";
  /** Opens /messages/<target_id>. */
  target_id: string;
  realm_id: string;
  id: string;
  display_name: string;
  handle: string;
  profile: string | null;
  is_verified: boolean;
  last_activity: string;
}

// Notifications v2 - sectioned Notifications page. Shapes mirror the Node
// /u/v2/notifications/* routes exactly (items enriched with a normalized
// fromUser that works for BOTH user and page senders).
export interface INotificationSender {
  entity_id: string;
  type: "user" | "realm" | "bot";
  realm_type?: string | null;
  display_name: string;
  handle: string;
  profile: string | null;
  is_verified: boolean;
}

export type NotificationPlatform = "web" | "android" | "ios";

/** Where tapping the row goes. One entry per platform; read only "web" here. */
export interface INotificationRedirect {
  platform: NotificationPlatform;
  type: string | null;
  /** In-app path, or an absolute URL when type is "external". Null = no
   *  destination on this platform, so the row must not be tappable. */
  route: string | null;
}

/** One button. Repeated per platform sharing an `id`; filter to "web". */
export interface INotificationAction {
  platform: NotificationPlatform;
  id: string;
  name: string;
  type:
    | "api-request"
    | "in-app-redirect"
    | "external-redirect"
    | "external-api-request";
  style: "primary" | "secondary" | "danger";
  order: number;
  after: "dismiss" | "refresh" | "none";
  route: string | null;
  url: string | null;
  /** Which API base `url` resolves against - the stack has two. */
  service: "user" | "realtime" | null;
  method: string | null;
  payload: Record<string, unknown> | null;
  headers: Record<string, string> | null;
}

export interface INotificationV2 {
  activity_revision?: number;
  community_entity_id?: string | null;
  is_anonymous?: boolean;
  notificationID: string;
  referenceID: string;
  referenceStatus: boolean | null;
  toUserID: string;
  fromUserID: string;
  fromUser: INotificationSender | null;
  content: { headline: string; details: string };
  date: { date: string; time: string | null };
  type: string;
  isRead: boolean;
  /** Server-driven row destination and buttons. Optional: an older server, or
   *  a type with no mapping, simply omits them. */
  redirects?: INotificationRedirect[];
  actions?: INotificationAction[];
}

export interface NotificationSectionData {
  items: INotificationV2[];
  total: number;
  unread: number;
  next: boolean;
}

/**
 * One row of the GROUPED notifications list: a single notification, or
 * several of the same action on the same thing - "Maya and 4 others reacted
 * to your post" - or, in Connections, everything from one person. What may
 * group, and how rows with buttons keep them, is decided by the server:
 * server/reusables/models/notificationgroups.js.
 */
export interface INotificationGroup {
  family?: string;
  community_entity_id?: string | null;
  /** Stable across refetches, so an expanded group stays expanded. */
  key: string;
  count: number;
  /** Unread NOTIFICATIONS in the group. */
  unread: number;
  /** Distinct people behind it. */
  actorCount: number;
  /** The sentence after the people ("reacted to your post"); null for a
   *  single, which keeps its own stored sentence. */
  action: string | null;
  /** Newest first, at most 20 - `count` says how many there are in all. */
  items: INotificationV2[];
}

export interface NotificationGroupSectionData {
  groups: INotificationGroup[];
  /** GROUPS, not notifications - it drives paging. */
  total: number;
  /** NOTIFICATIONS, as the ungrouped endpoints count them. */
  unread: number;
  next: boolean;
}

export type NotificationSectionKey = "activity" | "connections" | "system";

export interface NotificationsOverviewV2 {
  activity: NotificationSectionData;
  connections: NotificationSectionData;
  system: NotificationSectionData;
}

export interface UserSearchResult {
  id: string;
  entity_id: string;
  username: string;
  first_name: string;
  middle_name: string;
  last_name: string;
  birthdate: string; // ISO date string
  profile: string;
  gender: string;
  email: string;
  date_created: string; // ISO date string
  is_active: boolean;
  is_verified: boolean;
  has_connection: boolean;
  connection_accomplished: boolean;
  connection_id: string | null;
  is_action_by_user: boolean;
}

export interface Emoji {
  emoji_id: string;
  emoji_title: string;
  emoji_content: string;
  emoji_tags: string[];
  emoji_theme: string;
  priority: number;
  animated_preview: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  updated_by: string;
}

export interface IPostComment {
  comment_id: string;
  text: string;
  attachment: string | null;
  /** SerializerMethodField from newsfeed/serializers.py, see useLinkPreview's LinkPreviewData */
  link_preview?: any | null;
  created_at: string; // ISO DateTime string
  updated_at: string | null;
  deleted_at: string | null;
  parent_comment: string | null;
  post: string;
  entity: IFlexibleEntity | null;
  is_anonymous?: boolean;
  is_owner?: boolean;
  community?: ICommunityMetadata | null;
  entity_reaction_is_anonymous?: boolean | null;
  deleted_by: string | null;
  /**
   * Non-deleted replies under this comment. Annotated by the backend only on
   * the TOP-LEVEL list (threads are two levels deep, so a reply never has
   * children) and always present as 0 elsewhere - see newsfeed/views.py.
   */
  reply_count?: number;
  /**
   * Per-emoji reaction tallies, same shape as IPost['preview']. Only emojis
   * anyone actually reacted with have a row - a missing emoji means zero.
   */
  preview?: { count: number; emoji: string }[];
  /** The viewer's own reaction emoji_id, or null. Null for guests. */
  entity_reaction?: string | null;
}

export interface ICoordinatesAnchor {
  referenceID: string;
  label: string;
  longitude: number;
  latitude: number;
  heading: number | null;
  speed: number | null;
  accuracy?: number;
  timestamp?: number;
  mode: any | null;
  type: string;
}

export interface IDiaryPreview {
  latest_entry: string | null;
  top_tags: { id: number; name: string }[];
  total_entries: number;
}

export interface IPageModal {
  name: string;
  component: ReactNode;
}

export interface IPendingEntryAttachment {
  id: number;
  name: string | null;
  /** Object URL (URL.createObjectURL(file)) used for local preview only. */
  reference: any;
  caption: string;
  referenceMediaType: string;
  /** Real File sent to the server on save. */
  file: File;
}

export interface IEntryAttachment {
  file_id: string;
  file_type: string;
  file_name: string | null;
  url: string;
}

export interface INewEntry {
  is_encrypted?: boolean;
  title: string;
  content: string;
  mood: {
    id: number;
    value: number;
    name: string;
    emoji: string;
    label: string;
  } | null;
  tags: {
    id: number;
    name: string;
    label: string;
    value: number;
    is_new: boolean;
  }[];
  attachments: IEntryAttachment[];
  entry_date: string | null;
  is_private: boolean;
}

export interface IEntryTag {
  id: number;
  name: string;
}

export interface IEntryViewAttachment {
  id: string;
  created_at: string;
  file_type: string;
  file_name: string | null;
  url: string;
}

export interface IEntry {
  is_encrypted?: boolean;
  id: string;
  account: string;
  title: string;
  content: string;
  entry_date: string;
  mood: {
    emoji: string;
    id: number;
    name: string;
  } | null;
  is_private: boolean;
  tag_objects: IEntryTag[];
  attachments: IEntryViewAttachment[];
  entry_map_info: null;
  /** SerializerMethodField from diary/serializers.py, see useLinkPreview's LinkPreviewData */
  link_preview?: any | null;
  created_at: string;
  updated_at: string;
}

export interface IUserSettings {
  personal_info: null;
  map_feed_access: {
    enable_location: boolean;
    share_location: boolean;
    current_mode: number;
    toggleSpeed: boolean;
  };
  messages: {
    type: string;
  };
}

export interface IPreviewParicipants {
  userID: string;
  entityID: string;
  username: string;
  profile: string | null;
  clientID: string;
  channelID: string;
  instance: string | null;
}

export interface ISavedPost {
  id: string;
  post: {
    post_id: string;
    is_shared: boolean;
    file_type: string;
    caption: string;
    content_type: string;
    is_tagged: boolean;
    privacy_status: string;
    is_sponsored: boolean;
    is_live: boolean;
    is_archived: boolean;
    on_feed: string;
    date_posted: string;
    from_system: boolean;
    deleted_at: string | null;
    entity: IFlexibleEntity | null;
    is_anonymous?: boolean;
    is_owner?: boolean;
    community?: ICommunityMetadata | null;
    deleted_by: string | null;
  };
  saved_at: string;
  user: string;
}

/* ── Moments & Thoughts ─────────────────────────────────────────────────
 * Server: user_service newsfeed/moment_views.py (reads, views, edits) and
 * Node /posts/moments/create, /posts/thoughts/create (creation).
 */

/** An entity as EntitySerializer returns it - `details` is the account,
 *  realm or bot row it stands for. */
export interface IEntityRef {
  id: string;
  type: string;
  details: any;
}

/** The newest moment of one author, as a board tile draws it. */
/**
 * What a shared-post moment draws without fetching the post: its author,
 * caption and a thumbnail (the shared post's first photo/video, or the
 * original's when that post is itself a share). `available` false = gone, or
 * not yours to see - nothing else is sent then.
 */
export interface ISharedPreview {
  post_id: string;
  available: boolean;
  author?: IEntityRef;
  caption?: string;
  is_share?: boolean;
  thumbnail?: string | null;
  media_type?: string | null;
}

/**
 * A moment encoded on the device: always an MP4, with a poster image, and it
 * always plays to its end - a PHOTO without sound is a 30s still (viewers can
 * show its poster for the length), a photo WITH sound runs for its audio, a
 * video for itself.
 */
export interface IMomentMediaDetails {
  source?: "photo" | "video";
  has_audio?: boolean;
  poster?: { url: string; w?: number; h?: number } | null;
  duration_ms?: number;
}

export interface IMomentPreview {
  post_id: string;
  caption: string;
  is_shared: boolean;
  shared_post_id: string | null;
  /** For a shared post: the shared post's thumbnail (see ISharedPreview). */
  thumbnail: string | null;
  media_type: string | null;
  shared_preview?: ISharedPreview | null;
  event_preview?: { title: string; starts_at: string; host?: import("@/app/calendar/calendarApi").EventHost } | null;
  /** Encoded on the device: see IMomentMediaDetails (thumbnail is then the poster). */
  source?: "photo" | "video" | null;
  has_audio?: boolean | null;
  duration_ms?: number | null;
  date_posted: string;
  expires_at: string;
}

/** One author on the Moments board. */
export interface IMomentTrayEntry {
  entity: IEntityRef;
  is_self: boolean;
  moment_count: number;
  unseen_count: number;
  has_unseen: boolean;
  /** Where the viewer opens this author: first unseen, else first. */
  start_post_id: string;
  latest_at: string;
  latest: IMomentPreview;
}

export interface IMomentTray {
  results: IMomentTrayEntry[];
  /** Authors with something unseen - the board's "N new". */
  new_count: number;
  total: number;
}

/** For drawing a Moment ring on any avatar. */
export interface IMomentRing {
  has_moment: boolean;
  has_unseen: boolean;
  start_post_id: string;
}

export type ThoughtMood =
  | "chilling"
  | "busy"
  | "focused"
  | "traveling"
  | "celebrating"
  | "resting"
  | "hungry";

/** Who a moment or thought is shown to. ("Close" is designed but hidden
 *  until a close-friends list exists.) */
export type EphemeralAudience = "public" | "connections";

export interface IThought {
  post_id: string;
  entity_id: string;
  content: { text: string; mood: ThoughtMood | null };
  privacy_status: string;
  date_posted: string;
  expires_at: string;
  author?: IEntityRef;
  /** Only on your own thought, from thoughts/<id>/ - the "seen by N". */
  views?: number;
  /** Your reaction to someone else's thought (emoji id), if any. */
  my_reaction?: string | null;
}

export interface IThoughtsRail {
  mine: IThought | null;
  results: IThought[];
  /** Only when `results` is empty: connections, most-interacted first. */
  suggestions?: IEntityRef[];
}

export interface IEphemeralViewer {
  entity: IEntityRef;
  viewed_at: string | null;
  /** Latest of their view, reaction and reply - what the row's time shows. */
  last_activity_at?: string | null;
  reaction: { emoji_id: string; emoji: string } | null;
  replied: boolean;
}

export interface IEphemeralViewers {
  count: number;
  next: string | null;
  results: IEphemeralViewer[];
  totals: { views: number; reactions: number; replies: number };
}

/**
 * What a message replies to, as stored in `replyingTo`: a bare string is the
 * id of a MESSAGE (every message reply, and every message written before
 * moments); an object is a reply to - or a send of - a post, moment or
 * thought. Read it through normalizeReplyTarget (reusables/hooks/replyTargets)
 * rather than branching on the shape by hand.
 */
export type ReplyTargetType = "message" | "post" | "moment" | "thought";
export type ReplyingTo = string | { type: ReplyTargetType; id: string };

/**
 * The server-built card for what a message replies to - `replyedtarget` on a
 * message from /initConversation, one shape for every target type. `content`
 * is absent unless there is something to show.
 */
export interface ReplyTargetCard {
  type: ReplyTargetType;
  id: string;
  status: "active" | "expired" | "unavailable";
  is_anonymous?: boolean;
  author: {
    entity_id: string;
    type: string;
    display_name: string;
    handle: string;
    profile: string | null;
  } | null;
  content?: {
    /**
     * message: when the quoted message had no text of its own (a sent post,
     * a moment or thought reply) - the card it carried, drawn as the quote.
     */
    attached?: ReplyTargetCard;
    // message
    message_type?: string;
    text?: string;
    url?: string | null;
    // post / moment
    caption?: string;
    thumbnail?: string | null;
    media_type?: string | null;
    postType?: string;
    event?: import("@/app/calendar/calendarApi").CalendarEvent | null;
    file_type?: string;
    shared_post_id?: string | null;
    // moment / thought
    expires_at?: string | null;
  };
}

export interface IConversation {
  _id: string;
  conversationID: string;
  conversationType: string;
  sortID: string;
  messageID: string;
  sender: string;
  receivers: string[];
  seeners: string[];
  content: string;
  messageDate: string;
  isReply: boolean;
  replyingTo: ReplyingTo;
  reactions: any[];
  isDeleted: boolean;
  messageType: string;
  postType?: string;
  postcard?: ReplyTargetCard | null;
  unread: number;
  details: {
    id: string;
    entity_id: string;
    username: string;
    display_name: string;
    profile: string;
    // The display BADGE, normalised server-side: an account's is_badged or a
    // realm's is_verified, both arriving as this one field. NOT the account's
    // email-verified flag, which is a different thing entirely.
    is_verified?: boolean;
    // "user" | "realm" - the counterpart's entity type.
    type?: string;
    // "page" | "server" | "group" | ... Absent when the counterpart is a
    // person, which is what marks a conversation with a PAGE.
    realm_type?: string | null;
  };
  voice_participants: any[];
}

export interface IConversationList {
  items: IConversation[];
  total: number;
  next: boolean;
}

export interface ContactRowData {
  id: string;
  entityID: string;
  username: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  profile: string;
  isBadged?: boolean;
  connectionID: string;
  selfActed: boolean;
  involvedUserdetails: any;
  /** A realm counterpart's own type ("page", "group", ...); absent for a
   *  person or a bot. Only a page is flagged. */
  realmType?: string | null;
  // Contacts are entity<->entity, so a counterpart can be a page. Optional
  // because other producers of this shape (e.g. CreatePage's member picker)
  // only ever deal with users; treat a missing value as "user".
  // "bot" appears when the row came from a global entity search: membership is
  // entity-based, so a bot can be added to a realm exactly as a page can.
  entityType?: "user" | "realm" | "bot";
}

export interface IConversationSetup {
  _id: string;
  conversationID: string;
  conversationType: string;
  participant_ids: string[];
  createdAt: string | null;
  updatedAt: string | null;
  details: {
    id: string;
    entity_id: string;
    username: string | null;
    display_name: string;
    profile: string;
    privacy: boolean;
    type?: string | null;
    // The display BADGE, normalised server-side: an account's is_badged or a
    // realm's is_verified, both arriving as this one field. NOT the account's
    // email-verified flag.
    is_verified?: boolean;
    // "page" | "server" | "group" | ... Absent when the counterpart is a
    // person, which is what marks a conversation with a PAGE.
    realm_type?: string | null;
  };
  voice_participants: [];
}
