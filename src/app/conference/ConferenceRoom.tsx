/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { eventHref } from "@/app/calendar/calendarApi";
import { AiOutlineLoading3Quarters } from "react-icons/ai";
import { FiArrowRight, FiVideo, FiVideoOff } from "react-icons/fi";
import { BsFillMicFill, BsFillMicMuteFill } from "react-icons/bs";
import ConferenceVoiceWindow from "./ConferenceVoiceWindow";
import { useConferenceIdentity } from "./identity";
import IdentitySwitcher from "./IdentitySwitcher";
import {
  ConversationInfoRequest,
  CreateRealmInviteRequest,
  GetRealmInviteRequest,
  UpdateRealmInviteRequest,
} from "@/reusables/hooks/requests";
import { AuthenticationInterface } from "@/reusables/vars/interfaces";
import { useTheme } from "@/reusables/design";
import {
  CloseSSENotifications,
  SSENotificationsTRequest,
} from "@/reusables/hooks/sse";
import {
  notifyRequestError,
  resolveErrorMessage,
} from "@/reusables/hooks/errormessages";

function ConferenceRoom() {
  const authentication: AuthenticationInterface = useSelector(
    (state: any) => state.authentication,
  );
  // You as the conference sees you - yourself, or the page you are switched
  // into. Everything below that asks "is this me" asks it of this.
  const me = useConferenceIdentity();
  const alerts = useSelector((state: any) => state.alerts);
  const dispatch = useDispatch();
  const params = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { theme } = useTheme();

  const roomSlug = params.slug ?? "";
  const routeInvites = useMemo(
    () => (location.state as any)?.invites ?? [],
    [location.state],
  );
  const inviteToken = useMemo(() => {
    const query = new URLSearchParams(location.search);
    return query.get("invite_token")?.trim() ?? "";
  }, [location.search]);
  const [roomInfo, setRoomInfo] = useState<any>(null);
  const [inviteInfo, setInviteInfo] = useState<any>(null);
  const [inviteLoadError, setInviteLoadError] = useState<string | null>(null);
  const [isInviteLoading, setIsInviteLoading] = useState(false);
  const [isInviteUpdating, setIsInviteUpdating] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasJoined, setHasJoined] = useState(false);
  const [lobbyMicEnabled, setLobbyMicEnabled] = useState(true);
  const [lobbyCameraEnabled, setLobbyCameraEnabled] = useState(true);
  const [currentTime, setCurrentTime] = useState(() => Date.now());
  const [selfIsAdmin, setSelfIsAdmin] = useState(false);
  const [selfIsMember, setSelfIsMember] = useState(false);

  useEffect(() => {
    if (!roomSlug) {
      setLoadError("Missing conference slug.");
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);

    ConversationInfoRequest({
      conversationID: roomSlug,
      type: "conference",
    })
      .then((response) => {
        setRoomInfo(response);
        setIsLoading(false);
      })
      .catch((err) => {
        setRoomInfo(null);
        setLoadError(
          resolveErrorMessage(
            err,
            "We couldn't open that conference room. Check the link and try again.",
          ),
        );
        setIsLoading(false);
      });
  }, [roomSlug]);

  useEffect(() => {
    setHasJoined(false);
    setLobbyMicEnabled(true);
    setLobbyCameraEnabled(true);
  }, [roomSlug]);

  useEffect(() => {
    if (!inviteToken || !authentication.auth) {
      setInviteInfo(null);
      setInviteLoadError(null);
      setIsInviteLoading(false);
      return;
    }

    setIsInviteLoading(true);
    setInviteLoadError(null);

    GetRealmInviteRequest({ invite_token: inviteToken })
      .then((response) => {
        setInviteInfo(response?.result ?? null);
      })
      .catch((err) => {
        setInviteInfo(null);
        setInviteLoadError(
          resolveErrorMessage(
            err,
            "We couldn't open that invite. It may have expired.",
          ),
        );
      })
      .finally(() => {
        setIsInviteLoading(false);
      });
  }, [authentication.auth, inviteToken]);

  useEffect(() => {
    // The per-second tick only feeds the lobby's meeting-window status.
    // Stop it once joined so it doesn't re-render the conference tree.
    if (hasJoined) {
      return;
    }

    const interval = window.setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);

    return () => {
      window.clearInterval(interval);
    };
  }, [hasJoined]);

  useEffect(() => {
    if (!roomSlug || !authentication.auth) {
      return;
    }

    SSENotificationsTRequest(dispatch, alerts, authentication);

    return () => {
      CloseSSENotifications();
    };
  }, [roomSlug, authentication.auth]);

  const roomData = useMemo(() => {
    if (!roomInfo) {
      return null;
    }

    const groupdetails = roomInfo.conversationInfo ?? roomInfo;
    const resolvedConversationID =
      roomInfo.data._id || roomInfo.contactID || roomInfo.realm_id || roomSlug;
    const receivers =
      roomInfo.usersWithInfo?.map((mp: any) => mp._id) ??
      roomInfo.users?.map((mp: any) => mp._id) ??
      [];

    return {
      ...roomInfo,
      ...groupdetails,
      conversationID: resolvedConversationID,
      conversationType: "group",
      type: "video",
      callType: "video",
      isGroup: true,
      caller: {
        name: me.name,
        userID: authentication.user.userID,
        entityID: me.entityID,
      },
      recepients: receivers,
      groupdetails: {
        ...(groupdetails || {}),
        groupName:
          groupdetails?.data.conversationInfo.groupName ??
          groupdetails?.name ??
          roomSlug ??
          "Conference",
        privacy: groupdetails?.privacy ?? true,
        profile: groupdetails?.profile ?? "none",
        receivers,
        serverID: null,
      },
      invites: roomInfo.invites ?? routeInvites,
      initialEnableMic: lobbyMicEnabled,
      initialEnableCamera: lobbyCameraEnabled,
      instance: roomInfo.instance ?? null,
    };
  }, [
    me.name,
    me.entityID,
    authentication.user.userID,
    lobbyCameraEnabled,
    lobbyMicEnabled,
    routeInvites,
    roomInfo,
    roomSlug,
  ]);

  const meetingWindowState = useMemo(() => {
    if (!roomData) {
      return {
        canJoin: false,
        statusLabel: "Preparing room",
        helperLabel: "Loading meeting schedule.",
      };
    }

    const scheduleSource = roomData.data ?? roomData;
    const startAtRaw =
      scheduleSource.starts_at ??
      scheduleSource.conversationInfo?.starts_at ??
      null;
    const expiresAtRaw =
      scheduleSource.expires_at ??
      scheduleSource.conversationInfo?.expires_at ??
      null;

    const startAt = startAtRaw ? new Date(startAtRaw) : null;
    const expiresAt = expiresAtRaw ? new Date(expiresAtRaw) : null;
    const now = new Date();

    const validStartAt = startAt && !isNaN(startAt.getTime()) ? startAt : null;
    const validExpiresAt =
      expiresAt && !isNaN(expiresAt.getTime()) ? expiresAt : null;

    if (scheduleSource.conversationInfo?.event_id && !validStartAt) {
      return {
        canJoin: false,
        statusLabel: "Meeting ended",
        helperLabel: "This event has no upcoming meeting.",
      };
    }

    if (validStartAt && now < validStartAt) {
      return {
        canJoin: false,
        statusLabel: "Waiting to start",
        helperLabel: `Opens ${validStartAt.toLocaleString()}`,
      };
    }

    if (validExpiresAt && now > validExpiresAt) {
      return {
        canJoin: false,
        statusLabel: "Meeting ended",
        helperLabel: `Expired ${validExpiresAt.toLocaleString()}`,
      };
    }

    return {
      canJoin: true,
      statusLabel: "Ready to join",
      helperLabel: "Set your camera and microphone before joining.",
    };
  }, [roomData, currentTime]);

  // Your own address - none while acting as a page, whose invites are
  // matched by the entity the server resolved them to (its @slug, or its
  // contact email - community/invites.py).
  const normalizedUserEmail = me.email;
  const roomIsPrivate = Boolean(
    roomInfo?.groupdetails?.privacy ??
    roomInfo?.conversationInfo?.privacy ??
    roomInfo?.data?.conversationInfo?.privacy ??
    roomInfo?.privacy ??
    roomInfo?.is_private ??
    roomData?.groupdetails?.privacy ??
    roomData?.conversationInfo?.privacy ??
    roomData?.data?.conversationInfo?.privacy ??
    roomData?.privacy ??
    roomData?.is_private ??
    false,
  );
  const roomCreatorUserID =
    roomInfo?.data?.conversationInfo.createdBy ??
    roomInfo?.conversationInfo?.created_by_id ??
    roomInfo?.groupdetails?.createdBy ??
    roomInfo?.groupdetails?.created_by_id ??
    roomData?.conversationInfo?.createdBy ??
    roomData?.conversationInfo?.created_by_id ??
    roomData?.groupdetails?.createdBy ??
    roomData?.groupdetails?.created_by_id ??
    roomData?.createdBy ??
    roomData?.created_by_id ??
    null;
  const hostIsCreator =
    Boolean(roomCreatorUserID) &&
    String(roomCreatorUserID) === String(me.handle);
  const roomInvites = Array.isArray(roomData?.invites) ? roomData.invites : [];
  const selfEntityID = me.entityID;
  // An invite is yours when it went to your address OR to you - the acting
  // entity, a page included. One sent by @handle or picked from search stores
  // no email at all, only the entity (target_entity), so matching on the
  // address alone told those invitees it "belongs to another account".
  const inviteIsForMe = (invite: any) => {
    if (!invite) return false;
    const email = invite.target_email
      ? String(invite.target_email).trim().toLowerCase()
      : "";
    if (email && email === normalizedUserEmail) return true;
    const entityID = invite.target_entity?.id ?? invite.target_entity_id ?? null;
    return Boolean(entityID) && String(entityID) === String(selfEntityID);
  };
  const roomInviteForUser = useMemo(
    () => roomInvites.find(inviteIsForMe) ?? null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [normalizedUserEmail, selfEntityID, roomInvites],
  );
  const inviteTargetEmail = inviteInfo?.target_email
    ? String(inviteInfo.target_email).trim().toLowerCase()
    : "";
  const inviteMatchesUser = inviteIsForMe(inviteInfo);
  // Who the invite names, for the lines below - its address, or the person.
  const inviteTargetDetails = inviteInfo?.target_entity?.details;
  const inviteTargetLabel =
    inviteTargetEmail ||
    (inviteTargetDetails?.username && `@${inviteTargetDetails.username}`) ||
    (inviteTargetDetails?.slug && `@${inviteTargetDetails.slug}`) ||
    inviteTargetDetails?.name ||
    "another account";
  const invitePending =
    inviteInfo?.status === "pending" &&
    inviteMatchesUser &&
    Boolean(inviteToken);
  const inviteAccepted =
    inviteInfo?.status === "accepted" &&
    inviteMatchesUser &&
    Boolean(inviteToken);
  const inviteBlocked =
    Boolean(inviteToken) &&
    Boolean(inviteInfo) &&
    !inviteMatchesUser &&
    inviteInfo?.status !== "accepted";
  const effectiveInviteInfo = inviteInfo ?? roomInviteForUser;
  const effectiveInviteKind = String(effectiveInviteInfo?.kind ?? "");
  const effectiveInviteIsRequest = effectiveInviteKind === "request";
  const effectiveInviteMatchesUser = inviteIsForMe(effectiveInviteInfo);
  const effectiveInvitePending =
    effectiveInviteInfo?.status === "pending" &&
    effectiveInviteMatchesUser &&
    !effectiveInviteIsRequest;
  const effectiveRequestPending =
    roomIsPrivate &&
    effectiveInviteInfo?.status === "pending" &&
    effectiveInviteMatchesUser &&
    effectiveInviteIsRequest;
  const effectiveInviteAccepted =
    effectiveInviteInfo?.status === "accepted" && effectiveInviteMatchesUser;
  const effectiveInviteBlocked =
    roomIsPrivate &&
    Boolean(effectiveInviteInfo) &&
    !effectiveInviteMatchesUser &&
    effectiveInviteInfo?.status !== "accepted";
  const inviteRequiresSignIn =
    (Boolean(inviteToken) || roomIsPrivate) && authentication.auth !== true;
  const canProceedToConference =
    meetingWindowState.canJoin &&
    (!roomIsPrivate ||
      hostIsCreator ||
      selfIsMember ||
      effectiveInvitePending ||
      effectiveInviteAccepted);

  const inviteStatusContent = useMemo(() => {
    if (authentication.auth === null) {
      return {
        title: "Checking invitation access",
        description: "We're confirming your session before we load the invite.",
      };
    }

    if (inviteRequiresSignIn) {
      return {
        title: "Sign in to verify this invite",
        description:
          "This room uses invite matching, so we need your account first.",
      };
    }

    if (inviteToken && isInviteLoading) {
      return {
        title: "Loading invitation",
        description: "We're checking the invite details for this meeting.",
      };
    }

    if (inviteToken && inviteLoadError) {
      return {
        title: "Invitation unavailable",
        description: inviteLoadError,
      };
    }

    if (inviteToken && !inviteInfo) {
      return {
        title: "No invitation found",
        description: "This link does not include a valid invite token.",
      };
    }

    if ((inviteToken && inviteBlocked) || effectiveInviteBlocked) {
      return {
        title: "Invitation belongs to another account",
        description: `${
          me.isPage
            ? `You're acting as ${me.name}`
            : `Signed in as ${normalizedUserEmail || "this user"}`
        }, but this invite is for ${inviteTargetLabel}.`,
      };
    }

    if (inviteToken && invitePending) {
      return {
        title: "Invitation pending",
        description: `Ready for ${inviteTargetEmail || "you"}. You can accept it before joining.`,
      };
    }

    if (inviteToken && inviteAccepted) {
      return {
        title: "Invitation accepted",
        description: "You're cleared to enter this conference room.",
      };
    }

    if (roomIsPrivate && !effectiveInviteInfo) {
      if (hostIsCreator) {
        return {
          title: "Private conference",
          description: "You created this room, so you can join directly.",
        };
      }

      if (selfIsMember) {
        return {
          title: "Private conference",
          description:
            "You're a member of this room, so you can join directly.",
        };
      }

      return {
        title: "Private conference",
        description:
          "You cannot access this conference yet. Please send a request to join.",
      };
    }

    if (roomIsPrivate && effectiveRequestPending) {
      return {
        title: "Access request pending",
        description:
          "Your request is waiting for approval before you can join.",
      };
    }

    if (roomIsPrivate && effectiveInvitePending) {
      return {
        title: "Invitation pending",
        description: "Your invite is ready. Accept it to continue.",
      };
    }

    if (roomIsPrivate && effectiveInviteAccepted) {
      return {
        title: "Access approved",
        description: "You're cleared to enter this private conference room.",
      };
    }

    return {
      title: "Invitation loaded",
      description: roomIsPrivate
        ? "This private room can only be entered by invited members."
        : `Invite status: ${String(effectiveInviteInfo?.status ?? "none")}`,
    };
  }, [
    authentication.auth,
    effectiveInviteAccepted,
    effectiveInviteBlocked,
    effectiveInviteInfo,
    effectiveInvitePending,
    effectiveRequestPending,
    inviteAccepted,
    inviteBlocked,
    inviteInfo,
    inviteLoadError,
    invitePending,
    inviteRequiresSignIn,
    inviteTargetEmail,
    inviteTargetLabel,
    inviteToken,
    isInviteLoading,
    roomIsPrivate,
    normalizedUserEmail,
    me.isPage,
    me.name,
    selfIsMember,
  ]);

  const acceptInvite = async () => {
    if (!inviteToken && !roomInviteForUser) return;
    if (!inviteInfo && !roomInviteForUser) return;

    setIsInviteUpdating(true);
    try {
      const response = await UpdateRealmInviteRequest({
        invite_token: inviteToken || roomInviteForUser?.invite_token,
        status: "accepted",
      });

      setInviteInfo(response?.result ?? inviteInfo ?? roomInviteForUser);
      if (meetingWindowState.canJoin) {
        setHasJoined(true);
      }
    } catch (err) {
      // An expired or revoked invite is refused with a reason worth reading;
      // without this catch it was an unhandled rejection and a button that
      // simply stopped spinning.
      notifyRequestError(err, "We couldn't accept that invitation.");
    } finally {
      setIsInviteUpdating(false);
    }
  };

  const requestAccess = async () => {
    const realmId =
      roomData?.data.contactID ??
      roomData?.groupdetails?.realm_id ??
      roomData?.conversationInfo?.realm_id ??
      roomData?.data?.conversationInfo?.realm_id ??
      null;

    // Any entity may ask - the server takes the requester from the token. This
    // used to stop here without an email, so a page's request went nowhere.
    if (!realmId) return;

    setIsInviteUpdating(true);
    try {
      const response = await CreateRealmInviteRequest({
        realm_id: realmId,
        ...(normalizedUserEmail ? { target_email: normalizedUserEmail } : {}),
        kind: "request",
      });

      setInviteInfo(response?.result ?? roomInviteForUser);
    } catch (err) {
      notifyRequestError(err, "We couldn't send your request to join.");
    } finally {
      setIsInviteUpdating(false);
    }
  };

  const realmId = useMemo(() => {
    return (
      roomInfo?.contactID ??
      roomInfo?.realm_id ??
      roomInfo?.conversationInfo?.realm_id ??
      roomInfo?.data?.contactID ??
      roomInfo?.data?.conversationInfo?.realm_id ??
      roomData?.groupdetails?.realm_id ??
      roomData?.conversationInfo?.realm_id ??
      null
    );
  }, [roomInfo, roomData]);

  // Keep the local admin/member flags in sync with the loaded room info.
  // Membership is also derived from the realm member list (usersWithInfo /
  // users), which is always present in the conference payload, so existing
  // members are recognized even without the dedicated is_member flag.
  useEffect(() => {
    const memberList = Array.isArray(roomInfo?.usersWithInfo)
      ? roomInfo.usersWithInfo
      : Array.isArray(roomInfo?.users)
        ? roomInfo.users
        : [];
    const selfInMemberList = memberList.some(
      (member: any) =>
        String(member?.entityID) === String(me.entityID) ||
        String(member?.userID) === String(me.handle),
    );

    // The server sends the flags under data, as is_member just below - this
    // read roomInfo.is_admin, which is never there, so admins who hadn't
    // created the room were never treated as admins here.
    setSelfIsAdmin(
      Boolean(roomInfo?.is_admin) || Boolean(roomInfo?.data?.is_admin),
    );
    setSelfIsMember(
      Boolean(roomInfo?.data.is_member) ||
        Boolean(roomInfo?.data.is_admin) ||
        selfInMemberList,
    );
  }, [roomInfo, me.entityID, me.handle]);

  // Realtime: conference membership/access changed (role change, member
  // added/removed, or this user's join request resolved). These are signals
  // only, so we refetch the room info — which refreshes the member list and
  // the self admin/member flags that drive the lobby's join-vs-request gating.
  useEffect(() => {
    const handler = (event: any) => {
      const evt = event.detail?.event;
      if (
        evt !== "conference_members_changed" &&
        evt !== "conference_access_changed"
      ) {
        return;
      }

      let payload: any;
      try {
        payload = JSON.parse(event.detail.data);
      } catch {
        return;
      }

      if (
        realmId &&
        payload?.realm_id &&
        String(payload.realm_id) !== String(realmId)
      ) {
        return;
      }

      if (!roomSlug) {
        return;
      }

      ConversationInfoRequest({
        conversationID: roomSlug,
        type: "conference",
      })
        .then((response) => {
          if (response) {
            setRoomInfo(response);
          }
        })
        .catch(() => {
          // Non-fatal — keep the current room info on a failed refresh.
        });
    };

    document.addEventListener("room-events-relay", handler);
    return () => {
      document.removeEventListener("room-events-relay", handler);
    };
  }, [realmId, roomSlug]);

  const canJoinNow = canProceedToConference;
  const eventConference = roomInfo?.data?.conversationInfo ?? roomInfo?.conversationInfo;
  const showRequestPending =
    effectiveRequestPending && !effectiveInviteAccepted;
  const canRequestAccess =
    !eventConference?.event_id &&
    roomIsPrivate &&
    !hostIsCreator &&
    !selfIsMember &&
    authentication.auth === true &&
    !showRequestPending &&
    !effectiveInviteAccepted &&
    !effectiveInvitePending;
  const showRequestAccess = canRequestAccess;

  // Resolve the single primary lobby action once, in strict priority order,
  // so the button's onClick, disabled state, and label can never disagree.
  // Crucially, "join" is resolved before "request" — a member/creator who can
  // already enter must never fall through to requesting access.
  type LobbyAction =
    | "updating"
    | "signin"
    | "accept"
    | "join"
    | "request-pending"
    | "request"
    | "wait";
  const lobbyAction: LobbyAction = isInviteUpdating
    ? "updating"
    : inviteRequiresSignIn
      ? "signin"
      : effectiveInvitePending
        ? "accept"
        : canJoinNow
          ? "join"
          : showRequestPending
            ? "request-pending"
            : showRequestAccess
              ? "request"
              : "wait";

  if (isLoading) {
    return (
      <div
        className="cl-redesign tw-w-full tw-h-[100dvh] tw-flex tw-items-center tw-justify-center tw-bg-[var(--bg)]"
        data-theme={theme}
      >
        <AiOutlineLoading3Quarters className="tw-animate-spin tw-text-[22px] tw-text-[var(--text-2)]" />
      </div>
    );
  }

  if (loadError || !roomData) {
    return (
      <div
        className="cl-redesign tw-w-full tw-h-[100dvh] tw-flex tw-flex-col tw-items-center tw-justify-center tw-gap-[12px] tw-bg-[var(--bg)] tw-p-[24px]"
        data-theme={theme}
      >
        <span className="tw-text-[18px] tw-font-semibold tw-text-[var(--text)]">
          Conference room unavailable
        </span>
        <span className="tw-text-[13px] tw-text-[var(--text-2)] tw-text-center tw-max-w-[420px]">
          {loadError ?? "We couldn't load this meeting room."}
        </span>
        <button
          onClick={() => navigate("/conference")}
          className="tw-border-none tw-bg-[var(--brand)] tw-text-white tw-rounded-[var(--r-md)] tw-px-[14px] tw-py-[10px] tw-font-semibold tw-cursor-pointer"
        >
          Back to Conference
        </button>
      </div>
    );
  }

  if (!hasJoined) {
    return (
      <div
        data-theme={theme}
        className="cl-redesign tw-w-full tw-h-[100dvh] tw-bg-[var(--bg)] tw-text-[var(--text)] tw-overflow-hidden tw-flex tw-flex-col"
      >
        {/* Scrolls, and centres with margin:auto rather than align-items.
            The page is one screen tall with overflow hidden, so centring the
            cards cut off their top and bottom - on a phone, where they stack
            taller than the screen, the Join button could not be reached. */}
        <div className="tw-flex-1 tw-min-h-0 tw-overflow-y-auto tw-flex tw-justify-center tw-p-[16px] sm:tw-p-[24px]">
          <div className="tw-w-full tw-max-w-[1180px] tw-my-auto tw-grid tw-grid-cols-1 lg:tw-grid-cols-[1.3fr_0.9fr] tw-gap-[16px]">
            <div className="tw-rounded-[24px] tw-bg-[var(--surface)] tw-border tw-border-[var(--border)] tw-shadow-[var(--shadow-md)] tw-p-[18px] sm:tw-p-[24px] tw-flex tw-flex-col tw-gap-[16px]">
              <div className="tw-flex tw-items-center tw-justify-between tw-gap-[12px]">
                <div className="tw-flex tw-items-center tw-gap-[12px] tw-min-w-0">
                  <div className="tw-w-[46px] tw-h-[46px] tw-rounded-[18px] tw-bg-[var(--brand-soft)] tw-text-[var(--brand)] tw-flex tw-items-center tw-justify-center tw-border tw-border-[var(--border)]">
                    <FiVideo size={22} />
                  </div>
                  <div className="tw-flex tw-flex-col tw-items-start tw-min-w-0">
                    <span className="tw-text-[18px] sm:tw-text-[22px] tw-font-semibold tw-tracking-[-0.02em] tw-truncate tw-max-w-full">
                      {roomData.groupdetails?.groupName || "Conference"}
                    </span>
                    {eventConference?.event_id && <Link className="conference-list-event" to={eventHref(eventConference.event_id)}>
                      {[eventConference.event_name, eventConference.event_host_name].filter(Boolean).join(" · ")}
                    </Link>}
                    <span className="tw-text-[12px] sm:tw-text-[13px] tw-text-[var(--text-2)]">
                      Ready to join the meeting
                    </span>
                  </div>
                </div>
                <span className="tw-text-[12px] tw-text-[var(--text-2)] tw-rounded-[var(--r-pill)] tw-bg-[var(--surface-2)] tw-px-[10px] tw-py-[6px] tw-border tw-border-[var(--border)]">
                  Lobby
                </span>
              </div>

              <div className="tw-flex-1 tw-min-h-[180px] sm:tw-min-h-[260px] tw-rounded-[24px] tw-bg-[var(--surface-1)] tw-border tw-border-[var(--border)] tw-shadow-[var(--shadow-sm)] tw-flex tw-flex-col tw-items-center tw-justify-center tw-gap-[10px] tw-p-[24px]">
                <div className="tw-w-[84px] tw-h-[84px] tw-rounded-[28px] tw-bg-[var(--surface)] tw-border tw-border-[var(--border)] tw-flex tw-items-center tw-justify-center tw-text-[var(--brand)] tw-shadow-[var(--shadow-sm)]">
                  <FiVideo size={34} />
                </div>
                <span className="tw-text-[18px] tw-font-semibold tw-text-[var(--text)]">
                  {roomData.groupdetails?.groupName || "Conference"}
                </span>
                <span className="tw-text-[13px] tw-text-[var(--text-2)] tw-text-center tw-max-w-[420px]">
                  {effectiveInviteBlocked
                    ? "This invite belongs to a different account."
                    : effectiveInvitePending
                      ? "You can accept this invitation before joining."
                      : showRequestPending
                        ? "Your access request is waiting for approval."
                        : inviteRequiresSignIn
                          ? "Sign in to verify the invite before joining."
                          : roomIsPrivate &&
                              !effectiveInviteInfo &&
                              !selfIsMember
                            ? "This conference is private. Please send a request to join."
                            : "Set your camera and microphone before joining."}
                </span>
              </div>

              <div className="tw-grid tw-grid-cols-1 sm:tw-grid-cols-2 tw-gap-[12px]">
                <button
                  type="button"
                  onClick={() => setLobbyMicEnabled((prev) => !prev)}
                  className={`tw-h-[46px] tw-rounded-[var(--r-md)] tw-border tw-font-semibold tw-flex tw-items-center tw-justify-center tw-gap-[10px] tw-cursor-pointer ${
                    lobbyMicEnabled
                      ? "tw-bg-[var(--surface-2)] tw-border-[var(--border)] tw-text-[var(--text)]"
                      : "tw-bg-[var(--surface-1)] tw-border-[var(--border)] tw-text-[var(--text-2)]"
                  }`}
                >
                  {lobbyMicEnabled ? (
                    <BsFillMicFill size={18} />
                  ) : (
                    <BsFillMicMuteFill size={18} />
                  )}
                  {lobbyMicEnabled ? "Mic on" : "Mic off"}
                </button>
                <button
                  type="button"
                  onClick={() => setLobbyCameraEnabled((prev) => !prev)}
                  className={`tw-h-[46px] tw-rounded-[var(--r-md)] tw-border tw-font-semibold tw-flex tw-items-center tw-justify-center tw-gap-[10px] tw-cursor-pointer ${
                    lobbyCameraEnabled
                      ? "tw-bg-[var(--surface-2)] tw-border-[var(--border)] tw-text-[var(--text)]"
                      : "tw-bg-[var(--surface-1)] tw-border-[var(--border)] tw-text-[var(--text-2)]"
                  }`}
                >
                  {lobbyCameraEnabled ? (
                    <FiVideo size={18} />
                  ) : (
                    <FiVideoOff size={18} />
                  )}
                  {lobbyCameraEnabled ? "Camera on" : "Camera off"}
                </button>
              </div>
            </div>

            <div className="tw-rounded-[24px] tw-bg-[var(--surface)] tw-border tw-border-[var(--border)] tw-shadow-[var(--shadow-md)] tw-p-[18px] sm:tw-p-[24px] tw-flex tw-flex-col tw-gap-[16px] tw-justify-between">
              <div className="tw-flex tw-flex-col tw-gap-[8px]">
                <span className="tw-text-[18px] tw-font-semibold tw-text-[var(--text)]">
                  Join now
                </span>
                <span className="tw-text-[13px] tw-text-[var(--text-2)]">
                  You're about to enter the conference room.
                </span>
              </div>

              <div className="tw-flex tw-flex-col tw-gap-[12px]">
                {/* Who walks in - yourself or a page - and the chance to be the
                    other before you do. */}
                <IdentitySwitcher label="Joining as" className="tw-rounded-[20px]" />
                <div className="tw-rounded-[20px] tw-bg-[var(--surface-2)] tw-border tw-border-[var(--border)] tw-p-[14px] tw-flex tw-flex-col tw-gap-[8px] tw-shadow-[var(--shadow-sm)]">
                  <span className="tw-text-[12px] tw-text-[var(--text-2)]">
                    Room status
                  </span>
                  <span className="tw-text-[14px] tw-font-semibold tw-text-[var(--text)]">
                    {meetingWindowState.statusLabel}
                  </span>
                  <span className="tw-text-[12px] tw-text-[var(--text-2)]">
                    {meetingWindowState.helperLabel}
                  </span>
                </div>
                {(inviteToken || roomIsPrivate) && (
                  <div className="tw-rounded-[20px] tw-bg-[var(--surface-2)] tw-border tw-border-[var(--border)] tw-p-[14px] tw-flex tw-flex-col tw-gap-[8px] tw-shadow-[var(--shadow-sm)]">
                    <span className="tw-text-[12px] tw-text-[var(--text-2)]">
                      Invitation
                    </span>
                    <span className="tw-text-[14px] tw-font-semibold tw-text-[var(--text)]">
                      {inviteStatusContent?.title ?? "Invitation"}
                    </span>
                    <span className="tw-text-[12px] tw-text-[var(--text-2)] tw-leading-[1.5]">
                      {inviteStatusContent?.description ??
                        "We'll verify the invitation for this room."}
                    </span>
                  </div>
                )}
                {Array.isArray(roomData.invites) &&
                  roomData.invites.length > 0 && (
                    <div className="tw-rounded-[20px] tw-bg-[var(--surface-2)] tw-border tw-border-[var(--border)] tw-p-[14px] tw-flex tw-flex-col tw-gap-[8px] tw-shadow-[var(--shadow-sm)]">
                      <span className="tw-text-[12px] tw-text-[var(--text-2)]">
                        Invites
                      </span>
                      <span className="tw-text-[14px] tw-font-semibold tw-text-[var(--text)]">
                        {roomData.invites.length} invite
                        {roomData.invites.length === 1 ? "" : "s"} prepared
                      </span>
                    </div>
                  )}
                {/* Phones: these repeat the toggles just above - left out to keep the
                    Join button near. */}
                <div className="tw-rounded-[20px] tw-bg-[var(--surface-2)] tw-border tw-border-[var(--border)] tw-p-[14px] tw-hidden sm:tw-flex tw-flex-col tw-gap-[8px] tw-shadow-[var(--shadow-sm)]">
                  <span className="tw-text-[12px] tw-text-[var(--text-2)]">
                    Microphone
                  </span>
                  <span className="tw-text-[14px] tw-font-semibold tw-text-[var(--text)]">
                    {lobbyMicEnabled
                      ? "Will join with mic on"
                      : "Will join muted"}
                  </span>
                </div>
                <div className="tw-rounded-[20px] tw-bg-[var(--surface-2)] tw-border tw-border-[var(--border)] tw-p-[14px] tw-hidden sm:tw-flex tw-flex-col tw-gap-[8px] tw-shadow-[var(--shadow-sm)]">
                  <span className="tw-text-[12px] tw-text-[var(--text-2)]">
                    Camera
                  </span>
                  <span className="tw-text-[14px] tw-font-semibold tw-text-[var(--text)]">
                    {lobbyCameraEnabled
                      ? "Will join with camera on"
                      : "Will join camera off"}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  if (lobbyAction === "accept") {
                    await acceptInvite();
                    return;
                  }
                  if (lobbyAction === "join") {
                    setHasJoined(true);
                    return;
                  }
                  if (lobbyAction === "request") {
                    await requestAccess();
                  }
                }}
                disabled={
                  lobbyAction === "updating" ||
                  lobbyAction === "signin" ||
                  lobbyAction === "request-pending" ||
                  lobbyAction === "wait" ||
                  (effectiveInviteBlocked && !meetingWindowState.canJoin)
                }
                className="tw-h-[48px] tw-rounded-[var(--r-md)] tw-border-none tw-bg-[var(--brand)] tw-text-white tw-font-semibold tw-cursor-pointer tw-flex tw-items-center tw-justify-center tw-gap-[10px] tw-shadow-[var(--shadow-sm)] disabled:tw-opacity-[0.55] disabled:tw-cursor-not-allowed"
              >
                {lobbyAction === "updating" ? (
                  <>
                    <AiOutlineLoading3Quarters className="tw-animate-spin" />
                    Updating invite
                  </>
                ) : lobbyAction === "signin" ? (
                  "Sign in to continue"
                ) : lobbyAction === "accept" ? (
                  meetingWindowState.canJoin ? (
                    "Accept invitation & join"
                  ) : (
                    "Accept invitation"
                  )
                ) : lobbyAction === "join" ? (
                  "Join conference"
                ) : lobbyAction === "request-pending" ? (
                  "Request sent"
                ) : lobbyAction === "request" ? (
                  "Request access"
                ) : (
                  "Stay in lobby"
                )}
                <FiArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="cl-redesign tw-w-full tw-h-[100dvh] tw-flex tw-flex-col tw-bg-[var(--bg)] tw-overflow-hidden"
      data-theme={theme}
    >
      <div className="tw-flex-1 tw-min-h-0 tw-h-full">
        <ConferenceVoiceWindow
          key={roomSlug}
          data={roomData}
          realmId={realmId}
          canManageRequests={hostIsCreator || selfIsAdmin}
          selfUsername={me.handle}
        />
      </div>
    </div>
  );
}

export default ConferenceRoom;

