/* eslint-disable @typescript-eslint/no-explicit-any */
import { eventShareReference } from "@/app/calendar/calendarApi";
import { EventAnnouncement } from "@/app/calendar/EventAnnouncement";
import {
  getCommunity,
  listCommunities,
  type CommunityCard,
} from "@/reusables/hooks/communityRequests";
import {
  canContributeCommunity,
  postPublicationMessage,
  selectedCommunity,
} from "@/reusables/hooks/communityState";
import "./post-composer.css";
import Modal from "@/app/reusables/Modal";
import { SET_MUTATE_ALERTS } from "@/redux/types";
import { pickFiles } from "@/reusables/hooks/pickFiles";
import { useDragAndDrop } from "@/reusables/hooks/useDragAndDrop";
import { useLinkPreview } from "@/reusables/hooks/useLinkPreview";
import LinkPreviewCard from "@/app/reusables/LinkPreviewCard";
import { useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { CommunityDestinationAllowed } from "@/app/reusables/CommunityPostScope";
import HashtagField from "@/app/reusables/HashtagField";
import {
  PRIVACY_OPTIONS,
  defaultPrivacyStatus,
  findPrivacyOption,
  isPrivateProfile as privacyIsPrivateProfile,
} from "@/reusables/hooks/postPrivacy";
import { BsFileEarmarkPost } from "react-icons/bs";
import { useDispatch, useSelector } from "react-redux";
import PostMediaPreview, { type ComposerMedia } from "./PostMediaPreview";
import {
  CreatePostRequest,
  EntitySearchRequest,
  UploadMediaRequest,
} from "@/reusables/hooks/requests";
import { PiShareFat } from "react-icons/pi";
import PostItem from "@/app/tabs/profile/user/PostItem";
import {
  AuthenticationInterface,
  EntitySearchResult,
} from "@/reusables/vars/interfaces";
import { Avatar, BotFlag, Btn, Icon, PageFlag } from "@/reusables/design";
import { RiVerifiedBadgeFill } from "react-icons/ri";
import { limitFor } from "@/reusables/vars/uploads";
import {
  resolveErrorMessage,
  resolveResponseMessage,
} from "@/reusables/hooks/errormessages";

const POST_FAILED = "We couldn't publish that post. Please try again.";

const composerTabs = [
  { id: "write", label: "Write", icon: "edit_note" },
  { id: "audience", label: "Audience", icon: "public" },
  { id: "destination", label: "Post in", icon: "groups" },
  { id: "tags", label: "Tags", icon: "person_add_alt" },
  { id: "location", label: "Location", icon: "place" },
] as const;

type ComposerTab = (typeof composerTabs)[number]["id"];

function ComposerSkeleton({ tags = false }: { tags?: boolean }) {
  return (
    <div
      className={tags ? "cl-pc-tag-list" : "cl-pc-choices"}
      role="status"
      aria-label={tags ? "Searching for people, pages, and bots" : "Loading post destinations"}
    >
      {[0, 1, 2].map((index) => (
        <div className={tags ? "cl-pc-tag-row" : "cl-pc-choice"} key={index} aria-hidden="true">
          <span className={`cl-pc-placeholder ${tags ? "cl-pc-placeholder--avatar" : "cl-pc-placeholder--icon"}`} />
          <span className="cl-pc-placeholder-lines">
            <span className="cl-pc-placeholder" />
            <span className="cl-pc-placeholder" />
          </span>
          {tags && <span className="cl-pc-placeholder cl-pc-placeholder--check" />}
        </div>
      ))}
    </div>
  );
}

function TagIdentity({ entity, size }: { entity: EntitySearchResult; size: number }) {
  return (
    <Avatar id={entity.entity_id} entityId={entity.entity_id} name={entity.display_name}
      src={entity.profile ?? undefined} size={size} kind={entity.type}
      shape={entity.type === "user" ? "circle" : "rounded"} />
  );
}

function TagName({ entity, size }: { entity: EntitySearchResult; size: number }) {
  return (
    <span className="cl-pc-tag-name">
      <span>{entity.display_name}</span>
      {entity.is_verified && <RiVerifiedBadgeFill aria-label="Verified" size={size} color="var(--brand)" />}
      <PageFlag realmType={entity.realm_type} size={size} />
      <BotFlag type={entity.type} size={size} />
    </span>
  );
}

export function NewPostModal({
  toShare,
  sharedEvent,
  community: initialCommunity,
  sharePreviewData,
  withImage,
  profileInfo,
  otherEntityID,
  setcreateposttext,
  getpostprocess,
  onclose,
}: any) {
  const authentication: AuthenticationInterface = useSelector(
    (state: any) => state.authentication,
  );
  const alerts = useSelector((state: any) => state.alerts);

  const [isuploadingpost, setisuploadingpost] = useState<boolean>(false);
  const modalId = useId();
  const originalPost = useMemo(() => ({ ...sharePreviewData, read_only: true }), [sharePreviewData]);
  const [mainpostcaption, setmainpostcaption] = useState<string>("");
  const captionRef = useRef<HTMLTextAreaElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = useState<ComposerTab>("write");
  const [medialist, setmedialist] = useState<ComposerMedia[]>([]);
  const [editingMedia, setEditingMedia] = useState<number | null>(null);
  const mediaSequence = useRef(0);
  const mediaUrls = useRef(new Set<string>());

  // Audience for this post. The default mirrors the server's own rule so the
  // UI shows what will actually happen rather than claiming "Public" and being
  // overridden - see reusables/hooks/postPrivacy.
  const isPrivateProfile = privacyIsPrivateProfile(authentication);
  const [postPrivacy, setpostPrivacy] = useState<string>(() =>
    defaultPrivacyStatus(authentication),
  );
  const activePrivacy = findPrivacyOption(postPrivacy);

  // Entities selected to tag - users OR realms/pages. We keep the normalized
  // search objects (not just ids) so chips and results render avatars, names
  // and verified badges; entity_id is what gets submitted, since the backend
  // resolves tagging.users against entity_id.
  //
  // Posting on another user's profile pre-tags that profile owner as a
  // removable chip. Skipped on your own feed and when posting as a page/realm.
  const isViewingOtherProfile =
    !!profileInfo?.entityID &&
    authentication?.user?.entity_id != profileInfo?.entityID &&
    !otherEntityID;

  const profileDisplayName = [
    profileInfo?.firstName,
    profileInfo?.middleName && profileInfo?.middleName !== "N/A"
      ? profileInfo?.middleName
      : "",
    profileInfo?.lastName,
  ]
    .filter(Boolean)
    .join(" ")
    .trim();

  const [taggedEntities, settaggedEntities] = useState<EntitySearchResult[]>(
    isViewingOtherProfile
      ? [
          {
            entity_id: profileInfo.entityID,
            type: "user",
            display_name: profileDisplayName || profileInfo.username || "",
            handle: profileInfo.username || "",
            profile:
              !profileInfo.profile || profileInfo.profile === "none"
                ? null
                : profileInfo.profile,
            is_verified: !!profileInfo.isBadged,
            realm_type: null,
          },
        ]
      : [],
  );
  const [tagsearch, settagsearch] = useState<string>("");
  const [tagresults, settagresults] = useState<EntitySearchResult[]>([]);
  const [istagsearching, setistagsearching] = useState<boolean>(false);
  const dispatch = useDispatch();

  const actor =
    authentication.active_entity_context?.id ?? authentication.user.entity_id;
  const destinationContext = useContext(CommunityDestinationAllowed);
  const allowCommunityDestination =
    destinationContext && !isViewingOtherProfile;
  const privateShareSource =
    toShare && sharePreviewData?.community?.is_private
      ? sharePreviewData.community
      : null;
  const privateShareSourceId = privateShareSource?.entity_id;
  const fixedDestination = privateShareSource || initialCommunity;
  const taggedEntityKey = taggedEntities
    .map((entity) => entity.entity_id)
    .sort()
    .join(",");
  const currentActor = useRef(actor);
  currentActor.current = actor;
  const initialActor = useRef(actor);
  const mounted = useRef(true);
  const submitPending = useRef(false);
  const contextEpoch = useRef(0);
  const [communities, setCommunities] = useState<CommunityCard[]>(
    initialCommunity ? [initialCommunity] : [],
  );
  const [destination, setDestination] = useState<string>(
    (allowCommunityDestination ? fixedDestination?.entity_id : "") || "",
  );
  const [anonymous, setAnonymous] = useState(false);
  const [destinationError, setDestinationError] = useState("");
  const [accessBlocked, setAccessBlocked] = useState(false);
  const [visitedDestination, setVisitedDestination] = useState(false);
  const [destinationRefresh, setDestinationRefresh] = useState(0);
  const [discovery, setDiscovery] = useState<{ key: string; failed: boolean } | null>(null);
  const discoveryKey = JSON.stringify([actor, taggedEntityKey, privateShareSourceId, destinationRefresh]);
  const shouldDiscover = allowCommunityDestination && (visitedDestination || Boolean(fixedDestination));
  const destinationsLoading = shouldDiscover && discovery?.key !== discoveryKey;
  const destinationsFailed = discovery?.key === discoveryKey && discovery.failed;
  const community = selectedCommunity(communities, destination);
  const shownCommunity = community || (fixedDestination?.entity_id === destination ? fixedDestination : null);
  const blockedPrivateShare = Boolean(privateShareSource && (!allowCommunityDestination || destination !== privateShareSourceId));
  const availableDestinations = communities.filter(canContributeCommunity);
  useEffect(() => {
    if (!destinationError) return;
    dispatch({
      type: SET_MUTATE_ALERTS,
      payload: { alerts: { type: "warning", content: destinationError } },
    });
  }, [destinationError, dispatch]);
  useEffect(() => {
    mounted.current = true;
    const urls = mediaUrls.current;
    return () => {
      mounted.current = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);
  useEffect(() => {
    if (actor !== initialActor.current) {
      contextEpoch.current++;
      setmedialist([]);
      setmainpostcaption("");
      setAnonymous(false);
      setDestination("");
      onclose(false);
    }
  }, [actor, onclose]);
  useEffect(() => {
    if (!shouldDiscover) return;
    let active = true;
    const load = async () => {
      let page = 1;
      const joined: CommunityCard[] = [];
      do {
        const response = await listCommunities({
          joined: true,
          page,
          page_size: 100,
          tagged_entities: taggedEntityKey,
        });
        if (!active) return;
        joined.push(
          ...response.results.filter(
            (card) =>
              canContributeCommunity(card) &&
              (!privateShareSourceId ||
                card.entity_id === privateShareSourceId),
          ),
        );
        if (!response.next) break;
        page++;
      } while (active);
      if (active) {
        setCommunities(joined);
        setDiscovery({ key: discoveryKey, failed: false });
      }
    };
    load().catch(() => {
      if (active) setDiscovery({ key: discoveryKey, failed: true });
    });
    return () => { active = false; };
  }, [shouldDiscover, discoveryKey, taggedEntityKey, privateShareSourceId]);

  useEffect(() => {
    if (!allowCommunityDestination) return;
    const changed = (event: Event) => {
      const realmId = (event as CustomEvent).detail?.realm_id;
      if (!destination || (realmId && realmId !== shownCommunity?.realm_id)) {
        setDestinationRefresh((revision) => revision + 1);
        return;
      }
      contextEpoch.current++;
      setAccessBlocked(true);
      setmedialist([]);
      setDestinationError(
        "Community access changed. Reopen this composer to continue.",
      );
    };
    document.addEventListener("community-changed", changed);
    return () => {
      document.removeEventListener("community-changed", changed);
    };
  }, [
    allowCommunityDestination,
    destination,
    shownCommunity?.realm_id,
  ]);

  const isTagged = (entity: EntitySearchResult) =>
    taggedEntities.some((tagged) => tagged.entity_id === entity.entity_id);

  const toggleTag = (entity: EntitySearchResult) => {
    settaggedEntities((prev) =>
      prev.some((tagged) => tagged.entity_id === entity.entity_id)
        ? prev.filter((tagged) => tagged.entity_id !== entity.entity_id)
        : [...prev, entity],
    );
  };

  const removeTag = (entity: EntitySearchResult) => {
    settaggedEntities((prev) =>
      prev.filter((tagged) => tagged.entity_id !== entity.entity_id),
    );
  };

  // Debounced people search for the tagging panel. Mirrors SearchMiniDrawer:
  // only fires once the query is non-empty (and not a bare trailing "@").
  useEffect(() => {
    if (activeTab !== "tags") return;
    let active = true;
    settagresults([]);

    const timeoutRequest = setTimeout(() => {
      if (tagsearch.trim() !== "" && tagsearch.split("@")[1] !== "") {
        EntitySearchRequest(
          {
            searchdata: tagsearch,
            types: "user,realm,bot",
            realmTypes: "page",
            communityEntityId: destination || undefined,
          },
          dispatch,
          (value: boolean) => {
            if (active) setistagsearching(value);
          },
          alerts,
          (value: EntitySearchResult[]) => {
            if (active) settagresults(value);
          },
        );
      } else {
        setistagsearching(false);
        settagresults([]);
      }
    }, 600);

    setistagsearching(tagsearch.trim() !== "");

    return () => {
      active = false;
      clearTimeout(timeoutRequest);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tagsearch, activeTab, destination]);

  const addMediaFiles = (files: File[]) => {
    if (!mounted.current || submitPending.current || toShare) return;
    const rejected = files.filter(
      (file) => !file.type.includes("image") && !file.type.includes("video"),
    );
    if (rejected.length > 0) {
      dispatch({
        type: SET_MUTATE_ALERTS,
        payload: {
          alerts: {
            type: "warning",
            content: "Photos and Videos are only allowed",
          },
        },
      });
    }

    const oversized = files.some(
      (file) => file.size > limitFor("post_media").maxBytes,
    );
    if (oversized) {
      dispatch({
        type: SET_MUTATE_ALERTS,
        payload: {
          alerts: {
            type: "warning",
            content: `Cannot upload files greater than ${limitFor("post_media").label}`,
          },
        },
      });
    }

    const attachments = files
      .filter(
        (file) =>
          (file.type.includes("image") || file.type.includes("video")) &&
          file.size <= limitFor("post_media").maxBytes,
      )
      .map((file): ComposerMedia => {
        const reference = URL.createObjectURL(file);
        mediaUrls.current.add(reference);
        return { id: ++mediaSequence.current, name: file.name, reference, caption: "",
          referenceMediaType: file.type.includes("image") ? "image" : "video", file };
      });
    setmedialist((previous) => [...previous, ...attachments]);
  };

  const sendNonImageFilesProcess = async () => {
    const files = await pickFiles({ accept: "image/*,video/*" });
    addMediaFiles(files);
  };

  const { isDragging: isDraggingMedia, dragHandlers: mediaDragHandlers } =
    useDragAndDrop({
      onFiles: addMediaFiles,
      accept: "image/*,video/*",
      disabled: isuploadingpost || Boolean(toShare),
    });

  const linkPreview = useLinkPreview({
    text: mainpostcaption,
    enabled: !toShare && !isuploadingpost,
  });

  const CreatePostProcess = async () => {
    if (
      submitPending.current ||
      accessBlocked ||
      blockedPrivateShare ||
      (Boolean(destination) && (destinationsLoading || destinationsFailed)) ||
      actor !== initialActor.current ||
      (destination && !community)
    )
      return;
    if (toShare || mainpostcaption.trim() !== "" || medialist.length > 0) {
      submitPending.current = true;
      setisuploadingpost(true);

      // taggedEntities already includes the auto-tagged profile owner (when
      // posting on someone else's profile), so the submitted list is just their
      // entity_ids, deduped - that's what the backend matches tagging.users on.
      const validatedTaggedList = Array.from(
        new Set(
          taggedEntities.map((entity) => entity.entity_id).filter(Boolean),
        ),
      );

      const submissionEpoch = contextEpoch.current;
      const submissionToken = localStorage.getItem("authtoken") || undefined;
      try {
        if (community) {
          const confirmed = await getCommunity(community.realm_id);
          if (!canContributeCommunity(confirmed.result))
            throw new Error("Join this community before posting.");
        }
        if (
          !mounted.current ||
          currentActor.current !== actor ||
          submissionEpoch !== contextEpoch.current
        )
          return;
        let uploadedReferences: any[] = [];

        if (!toShare && medialist.length > 0) {
          const uploadResponse: any = await UploadMediaRequest(
            medialist.map((mp) => ({
              file: mp.file,
              caption: mp.caption,
              referenceMediaType: mp.referenceMediaType,
            })),
            "post",
            undefined,
            community
              ? {
                  community_entity_id: community.entity_id,
                  is_anonymous: anonymous,
                }
              : undefined,
            submissionToken,
          );

          uploadedReferences = uploadResponse.data.result.map(
            (mp: any, i: number) => ({
              id: i + 1,
              name: mp.fileName,
              reference: mp.fileDetails.data,
              caption: medialist[i]?.caption || "",
              referenceMediaType: mp.fileType,
            }),
          );
        }

        if (
          !mounted.current ||
          currentActor.current !== actor ||
          submissionEpoch !== contextEpoch.current
        )
          return;
        const response: any = await CreatePostRequest({
          ...(community
            ? {
                community_entity_id: community.entity_id,
                is_anonymous: anonymous,
              }
            : {}),
          content: {
            isShared: toShare && !sharedEvent,
            sharedEvent: sharedEvent ? eventShareReference(sharedEvent) : undefined,
            references: toShare && !sharedEvent
              ? [
                  {
                    id: 1,
                    name: null,
                    reference: sharePreviewData.post_id,
                    caption: "",
                    referenceMediaType: "shared_post",
                  },
                ]
              : uploadedReferences,
            data: mainpostcaption,
          },
          type: {
            fileType: toShare
              ? "shared_post"
              : medialist.length > 0
                ? "media"
                : "text", //text, image, video, file
            contentType: toShare
              ? "shared_post"
              : medialist.length > 0
                ? "media"
                : "text", //text, image, video
          },
          tagging: {
            isTagged: validatedTaggedList.length > 0 ? true : false,
            users: validatedTaggedList,
          },
          privacy: {
            status: community
              ? community.is_private
                ? "private"
                : "public"
              : postPrivacy,
            users: [], //userID for filteration depending on status
          }, //public, connections, private, custom
          onfeed: "feed",
          otherEntityID: community ? null : otherEntityID,
        });

        if (
          !mounted.current ||
          currentActor.current !== actor ||
          submissionEpoch !== contextEpoch.current
        )
          return;
        if (response.data.status) {
          linkPreview.dismiss();
          onclose(false);
          setisuploadingpost(false);
          setcreateposttext("");
          dispatch({
            type: SET_MUTATE_ALERTS,
            payload: {
              alerts: {
                type: "success",
                content: postPublicationMessage(response.data.approval),
              },
            },
          });
          getpostprocess();
        } else {
          // A refusal inside a 200 used to close nothing and say nothing -
          // the modal just stopped spinning with the post still unsaved.
          setisuploadingpost(false);
          dispatch({
            type: SET_MUTATE_ALERTS,
            payload: {
              alerts: {
                type: "warning",
                content: resolveResponseMessage(response, POST_FAILED),
              },
            },
          });
        }
      } catch (err: any) {
        if (
          !mounted.current ||
          currentActor.current !== actor ||
          submissionEpoch !== contextEpoch.current
        )
          return;
        console.log(err);
        setisuploadingpost(false);
        dispatch({
          type: SET_MUTATE_ALERTS,
          payload: {
            alerts: {
              type: "warning",
              content: resolveErrorMessage(err, POST_FAILED),
            },
          },
        });
      } finally {
        submitPending.current = false;
      }
    } else {
      dispatch({
        type: SET_MUTATE_ALERTS,
        payload: {
          alerts: {
            type: "warning",
            content: "Please provide a caption or media",
          },
        },
      });
    }
  };

  const activeEntity = authentication.active_entity_context;
  const fullName = authentication.user.fullName;
  const actorName = activeEntity?.name ||
    [fullName?.firstName, fullName?.middleName === "N/A" ? "" : fullName?.middleName, fullName?.lastName]
      .filter(Boolean).join(" ") || authentication.user.username || "My profile";
  const title = sharedEvent ? "Share event" : toShare ? "Share post" : "Create a post";
  const submitDisabled = isuploadingpost || accessBlocked || blockedPrivateShare ||
    Boolean(destination && (!community || destinationsLoading || destinationsFailed)) ||
    (!toShare && !mainpostcaption.trim() && medialist.length === 0);
  const editingAttachment = medialist.find((media) => media.id === editingMedia);
  const showTimeline = allowCommunityDestination && !destination && !fixedDestination && (
    activeTab !== "destination" || (!destinationsLoading && !destinationsFailed)
  );
  const activeTabLabel = composerTabs.find((tab) => tab.id === activeTab)?.label;
  const tabUnavailable = (tab: ComposerTab) => tab === "location" ||
    (tab === "audience" && Boolean(destination)) ||
    (tab === "destination" && !allowCommunityDestination) ||
    (tab === "tags" && blockedPrivateShare);

  const closeComposer = () => {
    if (!submitPending.current && !isuploadingpost) onclose(false);
  };

  const openTab = (tab: ComposerTab) => {
    if (tabUnavailable(tab) || isuploadingpost) return;
    if (tab === "destination") setVisitedDestination(true);
    setActiveTab(tab);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  };

  const chooseDestination = (id: string) => {
    if (id === destination) return;
    setDestination(id);
    setAnonymous(false);
    settagsearch("");
    settagresults([]);
    setDestinationError("");
  };

  const removeMedia = (media: ComposerMedia) => {
    if (mediaUrls.current.delete(media.reference)) URL.revokeObjectURL(media.reference);
    setmedialist((previous) => previous.filter((item) => item.id !== media.id));
    setEditingMedia((current) => current === media.id ? null : current);
  };

  const tagChips = taggedEntities.length > 0 && (
    <div className="cl-pc-chips" aria-label="Selected tags">
      {taggedEntities.map((entity) => (
        <span className="cl-pc-chip" key={entity.entity_id}>
          <TagIdentity entity={entity} size={20} />
          <TagName entity={entity} size={12} />
          <button type="button" className="cl-pc-icon-button" disabled={isuploadingpost}
            onClick={() => removeTag(entity)} aria-label={"Remove tag: " + entity.display_name}>
            <Icon n="close" s={14} />
          </button>
        </span>
      ))}
    </div>
  );

  const destinationChoice = (id: string, name: string, hint: string, locked = false) => (
    <label className="cl-pc-choice" data-selected={id === destination} key={id}>
      <span className="cl-pc-choice-icon" aria-hidden="true"><Icon n={id ? "groups" : "home"} s={20} /></span>
      <span className="cl-pc-choice-copy"><strong>{name}</strong><span className="cl-pc-meta">{hint}</span></span>
      {locked ? <span className="cl-pc-choice-icon" role="img" aria-label="Fixed destination"><Icon n="lock" s={16} /></span>
        : <input type="radio" name={modalId + "-destination"} checked={id === destination}
            disabled={isuploadingpost || accessBlocked} onChange={() => chooseDestination(id)} />}
    </label>
  );

  return (
    <Modal component={
      <section className="cl-post-composer" role="dialog" aria-modal="true"
        aria-labelledby={modalId + "-title"} aria-busy={isuploadingpost}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !isuploadingpost) { event.stopPropagation(); closeComposer(); }
        }}>
        <header className="cl-pc-header">
          <div className="cl-pc-heading">
            <span aria-hidden="true">{toShare ? <PiShareFat size={20} /> : <BsFileEarmarkPost size={18} />}</span>
            <h2 id={modalId + "-title"}>{title}</h2>
          </div>
          <button type="button" className="cl-pc-icon-button" aria-label="Close composer"
            disabled={isuploadingpost} onClick={closeComposer}>
            <Icon n="close" s={19} />
          </button>
        </header>
        <div ref={bodyRef} className="cl-pc-scroll thinscroller">
          <div className="cl-pc-identity">
            {anonymous
              ? <span className="cl-pc-anonymous-avatar" aria-hidden="true"><Icon n="person_outline" s={21} /></span>
              : <Avatar id={actor} name={actorName} size={36}
                  src={activeEntity?.profile || authentication.user.profile}
                  kind={activeEntity?.entity_type} />}
            <div>
              <strong>{anonymous ? "Anonymous member" : actorName}</strong>
              <div className="cl-pc-summary">
                {shownCommunity
                  ? <span><Icon n="groups" s={14} />{shownCommunity.name}</span>
                  : showTimeline && <span><Icon n="home" s={14} />Your timeline</span>}
                {shownCommunity
                  ? <span><Icon n={shownCommunity.is_private ? "lock" : "public"} s={13} />
                      {shownCommunity.is_private ? "Members only" : "Public community"}</span>
                  : !destination && <span>{activePrivacy.icon}{activePrivacy.label}</span>}
              </div>
            </div>
          </div>
          {blockedPrivateShare && <p className="cl-pc-notice" role="status">Open the community to share this private post.</p>}
          {destinationError && <p className="cl-pc-notice" role="status">{destinationError}</p>}
          {isuploadingpost && (
            <div className="cl-pc-progress" role="status" aria-label={toShare ? "Sharing post" : "Publishing post"}>
              {toShare ? "Sharing…" : "Publishing…"}<progress max={100} aria-hidden="true" />
            </div>
          )}
          <section className={"cl-pc-panel cl-pc-panel--" + activeTab}
            id={modalId + "-panel"} aria-label={activeTabLabel}>
            {activeTab === "write" && <>
              <div>
                <label className="cl-pc-field-label" htmlFor={modalId + "-caption"}>
                  {toShare ? "Add a caption" : "Write your post"}
                  {toShare && <span className="cl-pc-meta"> (optional)</span>}
                </label>
                <HashtagField className="cl-pc-caption-field" value={mainpostcaption} inputRef={captionRef}>
                  <textarea id={modalId + "-caption"} ref={captionRef} disabled={isuploadingpost}
                    value={mainpostcaption} className="cl-pc-caption thinscroller"
                    placeholder={sharedEvent ? "Say something about this event…" : toShare ? "Say something about this post…" : "What’s on your mind?"}
                    onChange={(event) => {
                      setcreateposttext(event.target.value);
                      setmainpostcaption(event.target.value);
                    }} />
                </HashtagField>
              </div>
              {tagChips}
              {!toShare && linkPreview.status === "ok" && linkPreview.preview && (
                <LinkPreviewCard preview={linkPreview.preview} variant="composer" onRemove={linkPreview.dismiss} />
              )}
              {toShare ? (
                <div className="cl-pc-share">
                  <h3>{sharedEvent ? "Event to share" : "Post to share"}</h3>
                  {sharedEvent ? <EventAnnouncement event={sharedEvent} showActions={false} /> : <PostItem isSharePreview={true} mp={originalPost} />}
                </div>
              ) : (
                <>
                  <div className="cl-pc-media-grid" aria-label="Post attachments">
                    {medialist.map((media) => (
                      <PostMediaPreview key={media.id} media={media} disabled={isuploadingpost}
                        editing={editingMedia === media.id}
                        onEdit={() => setEditingMedia((current) => current === media.id ? null : media.id)}
                        onRemove={() => removeMedia(media)} />
                    ))}
                    <button type="button" className={"cl-pc-add-media" + (isDraggingMedia ? " is-dragging" : "")}
                      disabled={isuploadingpost} autoFocus={Boolean(withImage)} onClick={sendNonImageFilesProcess}
                      aria-label="Add photo/video"
                      {...mediaDragHandlers}>
                      <span aria-hidden="true"><Icon n="add" s={24} /></span>
                      {isDraggingMedia ? "Drop to attach" : "Add photo/video"}
                    </button>
                  </div>
                  {editingAttachment && (
                    <label className="cl-pc-media-caption">
                      <span className="cl-pc-field-label">Caption for {editingAttachment.name}</span>
                      <input type="text" autoFocus disabled={isuploadingpost} value={editingAttachment.caption}
                        placeholder="Write a caption…" onChange={(event) => {
                          const caption = event.target.value;
                          setmedialist((previous) => previous.map((media) =>
                            media.id === editingAttachment.id ? { ...media, caption } : media));
                        }} />
                    </label>
                  )}
                </>
              )}
            </>}
            {activeTab === "audience" && <>
              <h3>Who can see this post?</h3>
              <div className="cl-pc-choices" role="group" aria-label="Post audience">
                {PRIVACY_OPTIONS.map((option) => (
                  <label className="cl-pc-choice" data-selected={postPrivacy === option.value} key={option.value}>
                    <span className="cl-pc-choice-icon" aria-hidden="true">{option.icon}</span>
                    <span className="cl-pc-choice-copy"><strong>{option.label}</strong>
                      <span className="cl-pc-meta">{option.hint}</span></span>
                    <input type="radio" name={modalId + "-audience"} disabled={isuploadingpost}
                      checked={postPrivacy === option.value} onChange={() => setpostPrivacy(option.value)} />
                  </label>
                ))}
              </div>
              {isPrivateProfile && postPrivacy === "public" &&
                <p className="cl-pc-meta">Your profile is private, but this post will be visible to everyone.</p>}
            </>}
            {activeTab === "destination" && <>
              <h3>Post in</h3>
              {destinationsLoading ? <ComposerSkeleton /> : destinationsFailed ? (
                <div className="cl-pc-empty" role="status">
                  <strong>Couldn’t load your communities.</strong>
                  <Btn type="button" size="sm" variant="outline" onClick={() => setDestinationRefresh((revision) => revision + 1)}>Retry</Btn>
                </div>
              ) : (
                <div className="cl-pc-choices" role="group" aria-label="Post destination">
                  {fixedDestination
                    ? destinationChoice(destination, fixedDestination.name,
                        fixedDestination.is_private ? "Private community" : "Public community", true)
                    : <>
                        {destinationChoice("", "Your timeline", "Post to your profile")}
                        {availableDestinations.map((card) => destinationChoice(card.entity_id, card.name,
                          card.is_private ? "Private community" : "Public community"))}
                      </>}
                  {destination && !community && !accessBlocked && (
                    <p className="cl-pc-meta" role="status">You can’t post to this community right now.</p>
                  )}
                </div>
              )}
            </>}
            {activeTab === "tags" && <>
              <h3>Tags</h3>
              <label className="cl-pc-search">
                <Icon n="search" s={19} />
                <input type="search" aria-label="Search people, pages, or bots" placeholder="Search people, pages, or bots"
                  disabled={isuploadingpost} value={tagsearch} onChange={(event) => settagsearch(event.target.value)} />
              </label>
              {tagChips}
              <div className="cl-pc-tag-results" aria-live="polite">
                {istagsearching ? <ComposerSkeleton tags /> : tagresults.length > 0 ? (
                  <div className="cl-pc-tag-list">
                    {tagresults.map((entity) => (
                      <label className="cl-pc-tag-row" key={entity.entity_id}>
                        <TagIdentity entity={entity} size={32} />
                        <span className="cl-pc-choice-copy">
                          <strong><TagName entity={entity} size={14} /></strong>
                          <span className="cl-pc-meta">@{entity.handle}</span>
                        </span>
                        <input type="checkbox" disabled={isuploadingpost} checked={isTagged(entity)}
                          onChange={() => toggleTag(entity)} />
                      </label>
                    ))}
                  </div>
                ) : (
                  <div className="cl-pc-empty">
                    <span className="cl-pc-empty-icon"><Icon n={tagsearch.trim() ? "search_off" : "person_search"} s={22} /></span>
                    <strong>{tagsearch.trim() ? "No matches found" : "Find people to tag"}</strong>
                    <span className="cl-pc-meta">{tagsearch.trim() ? "Try another name or @username." : "Search by name or @username."}</span>
                  </div>
                )}
              </div>
            </>}
          </section>
        </div>
        <footer className="cl-pc-footer">
          {shownCommunity && (
            <label className="cl-pc-anonymous">
              <input type="checkbox" disabled={isuploadingpost || accessBlocked} checked={anonymous}
                onChange={(event) => setAnonymous(event.target.checked)} aria-label="Post anonymously" />
              <strong>Post anonymously</strong>
              <span className="cl-pc-meta">{anonymous ? "Anonymous member" : actorName}</span>
            </label>
          )}
          <div className="cl-pc-footer-row">
            <nav className="cl-pc-tabs" aria-label="Post settings">
              {composerTabs.map((tab) => (
                <button type="button" className="cl-pc-tab" key={tab.id} disabled={isuploadingpost || tabUnavailable(tab.id)}
                  aria-label={tab.label} aria-current={activeTab === tab.id}
                  aria-controls={modalId + "-panel"} onClick={() => openTab(tab.id)}>
                  <span className="cl-pc-tab-icon">
                    {tab.id === "audience" && !destination ? activePrivacy.icon
                      : <Icon n={tab.id === "audience" && destination ? "lock" : tab.icon} s={19} />}
                    {tab.id === "tags" && taggedEntities.length > 0 &&
                      <span className="cl-pc-tag-count" aria-hidden="true">{taggedEntities.length}</span>}
                  </span>
                  <span>{tab.label}</span>
                </button>
              ))}
            </nav>
            <div className="cl-pc-actions">
              <Btn type="button" size="md" variant="outline" disabled={isuploadingpost} onClick={closeComposer}>Cancel</Btn>
              <Btn type="button" size="md" disabled={submitDisabled} onClick={CreatePostProcess}>
                {toShare ? "Share" : "Post"}
              </Btn>
            </div>
          </div>
        </footer>
      </section>
    } />
  );
}
