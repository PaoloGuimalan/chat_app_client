import { ContributionAvatar, ContributionName } from "@/app/reusables/ContributionAuthor";
import { EventAnnouncement } from "@/app/calendar/EventAnnouncement";
import { contributionAuthor, ownsContribution } from "@/reusables/hooks/contributionIdentity";
import PostDestination from "@/app/reusables/PostDestination";
import { communityProfilePath } from "@/reusables/routing/communityPaths";
import CommunityInteractionMenu from "@/app/reusables/CommunityInteractionMenu";
/* eslint-disable @typescript-eslint/no-explicit-any */
// import React from 'react'
import { useEffect, useId, useMemo, useRef, useState } from "react";
import DOMPurify from "dompurify";
import {
  highlightHashtags,
  useHashtagNavigation,
} from "@/reusables/hooks/hashtags";
import { BiLike } from "react-icons/bi";
import { PiChatCircle } from "react-icons/pi";
import { BsFileEarmarkExcel, BsPinMap } from "react-icons/bs";
import {
  AuthenticationInterface,
  Emoji,
  // IActivityCounts,
  IPost,
  IReference,
} from "@/reusables/vars/interfaces";
import { useSelector } from "react-redux";
import { Link, useLocation, useNavigate } from "react-router-dom";
import "react-responsive-carousel/lib/styles/carousel.min.css";
import { Carousel } from "react-responsive-carousel";
import Modal from "@/app/reusables/Modal";
import { IoMdClose } from "react-icons/io";
import { NewPostModal } from "@/app/widgets/modals/CreatePost/NewPostModal";
import SendPostModal from "@/app/widgets/modals/CreatePost/SendPostModal";
import SharePostButton from "./SharePostButton";
import CreateMomentModal from "@/app/tabs/moments/CreateMomentModal";
import LoadedPostItem from "./LoadedPostItem";
import UnavailablePostMessage from "@/app/tabs/messenger/partials/UnavailablePostMessage";
import FittedPostMedia from "./FittedPostMedia";
import VideoPlayer from "@/app/reusables/VideoPlayer";
import { motion, useInView } from "framer-motion";
import PostEmojis from "@/app/reusables/PostEmojis";
import { GetPostPreviewRequest, GetReactionTotalRequest, SavePostRequest, UnsavePostRequest } from "@/reusables/hooks/requests";
import { notifyRequestError } from "@/reusables/hooks/errormessages";
import SceneCard from "@/app/tabs/scenes/SceneCard";
import SceneCaption from "@/app/tabs/scenes/SceneCaption";
import PostComment from "@/app/widgets/items/PostComment";
import FeedReasonBanner from "@/app/reusables/FeedReasonBanner";
import CachedImage from "@/app/reusables/cachers/CachedImage";
import LinkPreviewCard from "@/app/reusables/LinkPreviewCard";
import { timeSince } from "@/reusables/hooks/reusable";
import PostPrivacyIcon from "@/app/reusables/PostPrivacyIcon";
import { persistViewPosts } from "@/reusables/hooks/localforagehelper";

import PostOptions from "./PostOptions";
import OverlayLoader from "@/app/reusables/loaders/OverlayLoader";
import OverlayMessage from "@/app/reusables/catchers/OverlayMessage";

import { useCommunityPostAccess } from "@/reusables/hooks/useCommunityPostAccess";
import { usePostUpdate } from "@/reusables/hooks/postUpdates";

function PostItem({
  isSharePreview,
  mp,
  show_archived,
  embedded = false,
  sceneViewer,
  showSceneActions = true,
  inFeed = false,
  sharedFeedCard,
  conversationPostHref,
}: {
  isSharePreview: boolean;
  mp: IPost;
  show_archived?: boolean;
  /** Review/archive cards already provide their own outer surface. */
  embedded?: boolean;
  sceneViewer?: { back: () => void; focusComments?: boolean };
  showSceneActions?: boolean;
  inFeed?: boolean;
  /** When embedded in a reshare, autoplay observes the enclosing feed card. */
  sharedFeedCard?: { readonly current: HTMLElement | null };
  conversationPostHref?: string;
}) {
  const authentication: AuthenticationInterface = useSelector(
    (state: any) => state.authentication,
  );
  const emojilist: Emoji[] = useSelector((state: any) => state.emojilist);
  const navigate = useNavigate();

  const [togglePostCarousel, settogglePostCarousel] = useState<boolean>(false);
  const [minimizedCaption, setminimizedCaption] = useState<boolean | null>(
    null,
  );
  const [toggleNewPostModal, settoggleNewPostModal] = useState<any>({
    toggle: false,
    withImage: false,
  });
  const [toggleSendPostModal, settoggleSendPostModal] =
    useState<boolean>(false);
  const [toggleAddToMoment, settoggleAddToMoment] = useState<boolean>(false);
  const [toggleEmojis, settoggleEmojis] = useState<boolean>(false);
  const [emojiLoading, setemojiLoading] = useState<boolean>(false);
  const [postState, setpostState] = useState<IPost>(mp);
  const caption = postState.caption ?? "";
  const references = postState.references ?? [];
  const reactionPreview = postState.preview;
  const readOnly = postState.read_only === true;
  const isScene = postState.content_type === "scene";
  const [sceneSavePending, setSceneSavePending] = useState(false);
  const [sceneComments, setSceneComments] = useState<"unopened" | "entering" | "open" | "closed">(
    sceneViewer?.focusComments ? "entering" : "unopened",
  );
  const saveRequest = useRef(false);
  const sceneThread = useRef<HTMLElement>(null);
  const sceneCommentButton = useRef<HTMLButtonElement>(null);
  const sceneCommentsId = useId();
  const priorSceneReaction = useRef<string | null>(null);
  const canInteract = !readOnly && authentication.auth === true &&
    (!postState.community?.is_private || postState.community.is_member);
  const communityAccessible = useCommunityPostAccess(postState, setpostState);
  usePostUpdate(mp, patch => setpostState(previous => ({ ...previous, ...patch })));

  // Captions are rendered as markup so #hashtags can be highlighted.
  // highlightHashtags escapes the text itself before wrapping anything, and
  // DOMPurify is the second line - a caption is user input and this is
  // dangerouslySetInnerHTML.
  //
  // Deliberately hashtags ONLY. Captions have never been linkified or
  // mention-highlighted, and turning that on here would change how every
  // existing post renders, which is a bigger change than was asked for.
  // Delegated onto the caption span - the tags inside it are raw HTML, so
  // there is no React element per tag to bind.
  const hashtagHandlers = useHashtagNavigation();

  const captionHtml = useMemo(
    () => DOMPurify.sanitize(highlightHashtags(postState.caption ?? "")),
    [postState.caption],
  );
  const [isProcessing, setisProcessing] = useState<boolean>(false);
  const [isRestored, setisRestored] = useState<boolean>(false);

  const timeDetail = timeSince(new Date(postState.date_posted));
  const dateposted = timeDetail;
  const textRef = useRef<HTMLSpanElement | null>(null);
  const textContainerRef = useRef<HTMLDivElement | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const location = useLocation();

  const author = contributionAuthor(postState);
  const isOwnPost = ownsContribution(postState, authentication.user.entity_id);
  const postAuthorAvatar = (size = 35) => <ContributionAvatar entity={author} size={size} />;

  // Pending community posts have no engagement score until publication.
  const toggleActivityCounts = useMemo(() => {
    const reactionsCount = (postState.preview ?? []).reduce(
      (sum, item) => sum + item.count,
      0,
    );
    const activityCount =
      (postState.score?.comments_count ?? 0) + (postState.score?.shares_count ?? 0);

    return reactionsCount + activityCount;
  }, [postState]);

  const total_reactions = useMemo(
    () => (reactionPreview ?? []).reduce((sum, item) => sum + item.count, 0),
    [reactionPreview],
  );

  const commentsCount = useMemo(
    () => postState.score?.comments_count ?? 0,
    [postState],
  );
  const shareCount = useMemo(() => postState.score?.shares_count ?? 0, [postState]);

  useEffect(() => {
    setminimizedCaption(caption.length >= 600);
  }, [caption]);

  const onProcessEmojiSelection = (emoji_id: string | null) => {
    if (isScene) priorSceneReaction.current = postState.entity_reaction;
    settoggleEmojis(false);
    setemojiLoading(true);
    setpostState((prev: IPost) => ({
      ...prev,
      entity_reaction: emoji_id,
    }));
  };

  const onSuccessEmojiSelection = (isReactionProcessed: boolean) => {
    setemojiLoading(false);

    if (!isReactionProcessed) {
      if (isScene) setpostState((previous) => ({ ...previous, entity_reaction: priorSceneReaction.current }));
      else setpostState(mp);

      return;
    }

    RefreshReactionTotalsProcess();
    if (postState.community) {
      GetPostPreviewRequest({ postID: postState.post_id }).then((result: IPost) => {
        if (isScene) setpostState((previous) => ({ ...previous, entity_reaction_is_anonymous: result.entity_reaction_is_anonymous }));
        else setpostState(result);
      }).catch(() => { });
    }
  };

  /**
   * Re-read the post's reaction tallies.
   *
   * Shared by the viewer's OWN reaction landing and by somebody else's
   * arriving on the live stream - both mean the same thing, that the numbers
   * on screen are behind.
   *
   * Only `preview` is replaced. `entity_reaction` is the viewer's own choice,
   * which somebody else reacting cannot change.
   */
  const RefreshReactionTotalsProcess = () => {
    GetReactionTotalRequest(postState.post_id)
      .then((response) => {
        setpostState((prev: IPost) => ({
          ...prev,
          preview: response,
        }));
      })
      .catch((err) => {
        console.log(err);
      });
  };

  const ref = useRef<HTMLDivElement>(null);
  const feedCard = sharedFeedCard ?? (inFeed ? ref : undefined);
  const canAutoPlay = !readOnly && !postState.is_archived && (!isSharePreview || Boolean(sharedFeedCard));
  const sessionStartTimeRef = useRef<number | null>(null);
  const isInView = useInView(ref, {
    amount: 0.6,
  });

  useEffect(() => {
    if (readOnly || conversationPostHref || !authentication.auth) { sessionStartTimeRef.current = null; return; }
    const isInNewsfeed = location.pathname === "/";
    if (!isOwnPost || isInNewsfeed) {
      if (isInView) {
        const viewedDate = new Date().toISOString();
        sessionStartTimeRef.current = Date.now();
        persistViewPosts(postState.post_id, {
          user_id: authentication.user.entity_id,
          post_owner_id: author?.id ?? "",
          duration: 0.5,
          created_at: viewedDate,
        });
      } else if (!isInView && sessionStartTimeRef.current) {
        const viewedDate = new Date(sessionStartTimeRef.current).toISOString();
        const endTime = Date.now();
        const duration = (endTime - sessionStartTimeRef.current) / 1000;
        sessionStartTimeRef.current = null;
        persistViewPosts(postState.post_id, {
          user_id: authentication.user.entity_id,
          post_owner_id: author?.id ?? "",
          duration: duration,
          created_at: viewedDate,
        });
      }
    }
  }, [authentication.auth, authentication.user.entity_id, author, isInView, isOwnPost, postState, location, readOnly, conversationPostHref]);

  if (!communityAccessible || postState.deleted_at || (!show_archived && postState.is_archived) ||
      (!readOnly && postState.community && postState.approval != null && postState.approval !== 1)) {
    if (embedded) return <UnavailablePostMessage scene={isScene} />;
    return (
      <div className="cl-post-item-unavailable tw-flex tw-flex-col tw-gap-[15px] tw-w-full tw-h-auto tw-min-h-[200px] tw-items-center tw-justify-center">
        <BsFileEarmarkExcel
          style={{ fontSize: "55px", color: "var(--text-2)" }}
        />
        <div className="tw-flex tw-w-full tw-max-w-[200px] tw-items-center tw-justify-center cl-text-body-sm tw-text-[var(--text-2)] ">
          <span>This post is unavailable</span>
        </div>
      </div>
    );
  }

  const refreshSceneShareTotal = () => {
    if (!isScene) return;
    GetPostPreviewRequest({ postID: postState.post_id }).then((result: IPost) =>
      setpostState((previous) => ({
        ...previous,
        score: { ...previous.score, shares_count: result.score?.shares_count ?? 0 },
      })),
    ).catch(() => {});
  };

  const toggleSceneSave = async () => {
    if (!canInteract || saveRequest.current) return;
    const saved = !postState.is_saved;
    const token = localStorage.getItem("authtoken");
    saveRequest.current = true;
    setSceneSavePending(true);
    try {
      await (saved ? SavePostRequest : UnsavePostRequest)(postState.post_id);
      if (token !== localStorage.getItem("authtoken")) return;
      setpostState((previous) => ({
        ...previous,
        is_saved: saved,
        saves_count: Math.max(0, (previous.saves_count ?? 0) + (saved ? 1 : -1)),
      }));
      const latest: IPost | null = await GetPostPreviewRequest({ postID: postState.post_id }).catch(() => null);
      if (latest && token === localStorage.getItem("authtoken")) {
        setpostState((previous) => ({
          ...previous,
          is_saved: latest.is_saved,
          saves_count: latest.saves_count ?? previous.saves_count,
        }));
      }
    } catch (error) {
      if (token === localStorage.getItem("authtoken")) {
        notifyRequestError(error, saved ? "We couldn't save that post." : "We couldn't remove that post from saved.");
      }
    } finally {
      saveRequest.current = false;
      setSceneSavePending(false);
    }
  };

  const sceneSave = { toggle: toggleSceneSave, pending: sceneSavePending };
  const headerAvatarSize = isScene ? 44 : 35;
  const eventContent = postState.content_type === "event" && (postState.event
    ? <EventAnnouncement event={postState.event} />
    : <div className="cl-event-unavailable">Event unavailable</div>);
  const conversationFooter = conversationPostHref && !isScene && (
    <Link className="cl-post-message-open cl-text-body-sm tw-font-semibold" to={conversationPostHref}>
      Open post
    </Link>
  );

  const postOptions = authentication.auth && !readOnly && !conversationPostHref && (!isScene || showSceneActions) && (
    <PostOptions
      post={postState}
      saveAction={isScene ? sceneSave : undefined}
      onTaggingChange={(tagging) =>
        setpostState((prev) => ({ ...prev, tagging }))
      }
      onProcess={() => {
        setisProcessing(true);
      }}
      onFinish={(type: string) => {
        switch (type) {
          case "deleted":
            setpostState((prev) => ({
              ...prev,
              deleted_at: true,
              deleted_by: true,
            }));
            break;
          case "archived":
            setpostState((prev) => ({ ...prev, is_archived: true }));
            break;
          case "unarchived":
            setpostState((prev) => ({ ...prev, is_archived: false }));
            setisProcessing(false);
            setisRestored(true);
            break;
          default:
            setisProcessing(false);
            break;
        }
      }}
      onError={() => {
        setisProcessing(false);
      }}
    />
  );
  const postHeader = (
    <div className={`tw-w-full tw-flex tw-gap-[7px] ${isScene ? "tw-items-start" : "tw-items-center"}`}>
      <div className={isScene ? "cl-scene-header-avatar" : "tw-w-[35px] tw-h-[35px] tw-mr-[10px]"}>
        {postAuthorAvatar(headerAvatarSize)}
      </div>
      <div className="tw-flex tw-flex-1 tw-min-w-0 tw-flex-col tw-items-start tw-gap-[2px]">
        <div className="tw-text-left tw-flex tw-flex-wrap tw-items-baseline">
          <span
            style={{ cursor: author ? "pointer" : "default" }}
            className="cl-feed-card__title tw-break-keep cl-text-body tw-font-semibold tw-select-none tw-border-solid tw-border-transparent tw-border-[0px] tw-border-b-[1px]"
            onClick={() => {
              if (!author) return;
              if (author.type === "realm") {
                navigate(author.details.type === "community"
                  ? communityProfilePath({ slug: author.details.slug, realm_id: author.details.realm_id || author.details.id })
                  : `/${author.details.slug}`);
                return;
              }
              navigate(`/${author.details.username}`);
            }}
          >
            <ContributionName entity={author} />
          </span>
          &nbsp;
          {postState.content_type === "profile" && (
            <span className="cl-text-body">changed profile picture</span>
          )}
          {postState.content_type === "cover_photo" && (
            <span className="cl-text-body">changed cover photo</span>
          )}
          &nbsp;
          <PostDestination post={postState} />
        </div>
        <span className="cl-text-caption">
          <PostPrivacyIcon community={postState.community} status={postState.privacy_status} size={isScene ? 17 : undefined} />
          {dateposted}
          {(postState.is_edited || postState.updated_at) && <span className="cl-post-edited" title={postState.updated_at ? `Edited ${new Date(postState.updated_at).toLocaleString()}` : "Edited"}>· Edited</span>}
        </span>
      </div>
      {!isScene && postOptions}
    </div>
  );

  const statusOverlays = (
    <>
      {isProcessing && (
        <OverlayLoader className="cl-feed-card__overlay tw-absolute tw-w-full tw-h-full tw-opacity-[0.8] tw-z-[5] tw-flex tw-items-center tw-justify-center tw-rounded-md" />
      )}
      {isRestored && (
        <OverlayMessage
          message="Post Restored"
          className="cl-feed-card__overlay tw-absolute tw-w-full tw-h-full tw-opacity-[0.8] tw-z-[5] tw-flex tw-items-center tw-justify-center tw-rounded-md"
        />
      )}
    </>
  );
  const shareModals = (
    <>
      {toggleAddToMoment && (
        <CreateMomentModal
          sharedPost={postState}
          onClose={() => { settoggleAddToMoment(false); refreshSceneShareTotal(); }}
        />
      )}
      {toggleSendPostModal && (
        <SendPostModal
          postID={postState.post_id}
          postType={postState.content_type}
          onClose={() => { settoggleSendPostModal(false); refreshSceneShareTotal(); }}
        />
      )}
      {toggleNewPostModal.toggle && (
        <NewPostModal
          toShare={true}
          sharePreviewData={postState}
          withImage={toggleNewPostModal.withImage}
          profileInfo={{
            id: authentication.user.userID,
            entityID: authentication.user.entity_id,
            username: authentication.user.username,
          }}
          otherEntityID={null}
          setcreateposttext={() => { }}
          getpostprocess={refreshSceneShareTotal}
          onclose={settoggleNewPostModal}
        />
      )}
    </>
  );
  const comments = (
    <PostComment
      community={postState.community}
      post_id={postState.post_id}
      parent_id={null}
      autoFocusComposer={sceneViewer?.focusComments}
      realtime
      onPostReaction={RefreshReactionTotalsProcess}
      onCommentCountChange={(delta) =>
        setpostState((previous) => ({
          ...previous,
          score: {
            ...previous.score,
            comments_count: Math.max(0, (previous.score?.comments_count ?? 0) + delta),
          },
        }))
      }
    />
  );

  if (isScene) {
    const sceneCommentsOpen = sceneComments === "open" || sceneComments === "entering";
    const closeComments = () => {
      if (sceneThread.current?.contains(document.activeElement)) sceneCommentButton.current?.focus();
      setSceneComments("closed");
    };
    const toggleComments = () => {
      if (sceneViewer) {
        if (sceneCommentsOpen) closeComments();
        else setSceneComments("open");
      } else {
        navigate(`/scenes/${encodeURIComponent(postState.post_id)}`, {
          state: { sceneBackTo: location.pathname + location.search + location.hash, focusSceneComments: true },
        });
      }
    };
    return (
      <div
        ref={ref}
        className={`cl-post-item-shell tw-w-full tw-relative${sceneViewer ? " cl-scene-layout" : ""}${isSharePreview ? " cl-scene-share-source" : ""}`}
        data-comments-open={sceneViewer ? sceneCommentsOpen : undefined}
        data-comments-entering={sceneComments === "entering" || undefined}
        onAnimationEnd={sceneComments === "entering" ? (event) => {
          if (event.animationName === "cl-scene-panel-enter") setSceneComments("open");
        } : undefined}
      >
        {statusOverlays}
        {shareModals}
        {!sceneViewer && !isSharePreview && mp.feed_reason && (
          <FeedReasonBanner reason={mp.feed_reason} className="cl-scene-feed-reason" />
        )}
        <SceneCard
          key={references[0]?.reference}
          post={postState}
          header={postHeader}
          options={postOptions}
          onBack={sceneViewer?.back}
          viewer={Boolean(sceneViewer)}
          autoPlay={!sceneViewer && canAutoPlay}
          feedCard={feedCard}
          showActions={showSceneActions}
          canInteract={canInteract}
          commentPanel={sceneViewer ? { id: sceneCommentsId, open: sceneCommentsOpen, trigger: sceneCommentButton } : undefined}
          onComment={toggleComments}
          caption={postState.caption && (
            <SceneCaption text={postState.caption} html={captionHtml} viewer={Boolean(sceneViewer)} />
          )}
          share={{
            toFeed: () => settoggleNewPostModal({ toggle: true, withImage: false }),
            inMessage: () => settoggleSendPostModal(true),
            toMoment: () => settoggleAddToMoment(true),
          }}
          save={sceneSave}
          reaction={{
            count: total_reactions,
            pending: emojiLoading,
            onStart: onProcessEmojiSelection,
            onFinish: onSuccessEmojiSelection,
          }}
        />
        {sceneViewer && (
          <aside
            ref={sceneThread}
            id={sceneCommentsId}
            className="cl-scene-layout__comments"
            aria-hidden={!sceneCommentsOpen}
            aria-label="Comments"
            {...(!sceneCommentsOpen && { inert: "" })}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !event.defaultPrevented) {
                event.stopPropagation();
                closeComments();
              }
            }}
          >
            {sceneComments !== "unopened" && (
              <div className="cl-scene-layout__panel">
                <div className="cl-scene-layout__heading">
                  <h1>Comments</h1>
                  <button className="cl-scene-layout__button" type="button" onClick={closeComments} aria-label="Close comments" tabIndex={sceneCommentsOpen ? 0 : -1}>
                    <IoMdClose size={24} aria-hidden="true" />
                  </button>
                </div>
                <div className="cl-scene-layout__thread">{comments}</div>
              </div>
            )}
          </aside>
        )}
      </div>
    );
  }

  return (
    <div ref={ref} className="cl-post-item-shell tw-w-full tw-relative">
      {statusOverlays}
      {shareModals}
      {minimizedCaption !== null && (
        <div
          style={{
            border: embedded ? "none" : isSharePreview
              ? "1px solid var(--border)"
              : "0px solid transparent",
            borderRadius: !embedded && isSharePreview ? "var(--r-lg)" : "0px",
            overflow: isSharePreview ? "hidden" : "visible",
          }}
          className="cl-post-item-card tw-w-full tw-p-[20px] tw-pb-[7px] tw-flex tw-flex-col tw-gap-[10px]"
        >
          {/* Why this post is here at all, above the author row - the same
              order the sentence reads in ("X commented on this post" THEN the
              post). Only the newsfeed sends a reason, and only for the cases
              worth explaining, so this is silent everywhere else. Read off the
              prop rather than postState: it belongs to the feed row that
              delivered the post, and nothing this card does to the post
              changes it. */}
          {!isSharePreview && mp.feed_reason && (
            <FeedReasonBanner reason={mp.feed_reason} />
          )}
          {postHeader}
          <div
            className={`tw-w-full tw-flex tw-flex-col tw-items-center tw-gap-[10px] ${postState.content_type === "event" ? "" : "tw-min-h-[35px]"} tw-justify-center`}
          >
            <div
              ref={textContainerRef}
              className={`tw-w-full tw-flex ${embedded ? "tw-justify-start" : "tw-justify-center"} ${minimizedCaption ? "tw-max-h-[120px]" : "tw-max-h-none"
                } tw-overflow-y-hidden`}
            >
              <span
                ref={textRef}
                className={`cl-text-body tw-text-left c1`}
                {...hashtagHandlers}
                dangerouslySetInnerHTML={{ __html: captionHtml }}
              />
            </div>
            {postState.link_preview && (
              <LinkPreviewCard
                preview={postState.link_preview}
                variant="display"
              />
            )}
            {minimizedCaption && (
              <button
                onClick={() => {
                  setminimizedCaption(false);
                }}
                className={`cl-feed-card__toggle cl-text-caption tw-text-left tw-bg-transparent tw-p-[5px] tw-border-none tw-cursor-pointer tw-rounded-[4px]`}
              >
                Expand
              </button>
            )}
            {!minimizedCaption && caption.length >= 600 && (
              <button
                onClick={() => {
                  setminimizedCaption(true);
                }}
                className={`cl-feed-card__toggle cl-text-caption tw-text-left tw-bg-transparent tw-p-[5px] tw-border-none tw-cursor-pointer tw-rounded-[4px]`}
              >
                See less
              </button>
            )}
            {eventContent}
            {togglePostCarousel && (
              <Modal
                component={
                  <div
                    style={{
                      maxWidth:
                        references.length > 0
                          ? postState.is_shared
                            ? window.innerWidth >= 842
                              ? "600px"
                              : "none"
                            : "1400px"
                          : window.innerWidth >= 842
                            ? "600px"
                            : "none",
                    }}
                    className={`cl-post-item-modal-shell custom:tw-rounded-[7px] tw-rounded-[0px] custom:tw-w-[95%] custom:tw-h-[95%] tw-w-[100%] tw-h-[100%] custom:tw-max-h-[800px] tw-max-h-full tw-flex tw-flex-row tw-flex-wrap ${postState.is_shared || references.length === 0
                      ? ""
                      : "custom:tw-overflow-hidden"
                      } tw-overflow-auto ${window.innerWidth >= 842 ? "x-scroll" : "t-scroll"
                      }`}
                  >
                    {/* <div className="tw-w-[calc(100%-22px)] tw-p-[10px] tw-pl-[12px] tw-pr-[10px] tw-pt-[10px] tw-flex tw-items-center tw-justify-start tw-bg-transparent">
                        <span className="cl-text-body tw-font-semibold tw-flex tw-flex-1 tw-font-Inter">
                          Post
                        </span>
                        <button
                          onClick={() => {
                            settogglePostCarousel(false);
                          }}
                          className="tw-w-[25px] tw-h-[20px] tw-border-none tw-bg-transparent tw-cursor-pointer"
                        >
                          <IoMdClose style={{ fontSize: "17px" }} />
                        </button>
                      </div> */}
                    {!postState.is_shared && (
                      <Carousel
                        className="tw-bg-black tw-w-full tw-h-full tw-flex-1 tw-min-w-[350px]"
                        showIndicators={false}
                        showThumbs={false}
                      >
                        {references.map((mpr: IReference) => {
                          if (mpr.reference_media_type.includes("image")) {
                            return (
                              <div
                                key={mpr.reference_id}
                                className="tw-h-full tw-bg-black"
                              >
                                <CachedImage
                                  src={mpr.reference}
                                  className="tw-w-full tw-h-full tw-object-contain"
                                />
                              </div>
                            );
                          } else if (
                            mpr.reference_media_type.includes("video")
                          ) {
                            return (
                              <div
                                key={mpr.reference_id}
                                className="tw-h-full tw-max-h-full tw-bg-black"
                              >
                                {/* Carries on from the feed copy, which the
                                    comment button opens this over. */}
                                <VideoPlayer
                                  src={mpr.reference}
                                  continuePlayback
                                  pauseWhenHidden
                                  className="tw-w-full tw-h-full"
                                  videoClassName="tw-w-full tw-h-full"
                                />
                              </div>
                            );
                          } else {
                            return <></>;
                          }
                        })}
                      </Carousel>
                    )}
                    <div
                      className={`tw-flex tw-flex-1 tw-max-w-full ${references.length > 0
                        ? postState.is_shared
                          ? "custom:tw-max-w-full"
                          : "custom:tw-max-w-[440px]"
                        : "custom:tw-max-w-full"
                        } tw-min-w-[350px] cl-post-item-modal-side tw-flex-col tw-pb-[10px] ${postState.is_shared || references.length === 0
                          ? ""
                          : "custom:tw-h-full"
                        }`}
                    >
                      <div className="tw-w-full tw-p-[25px] tw-flex tw-justify-between tw-gap-[12px]">
                        <div className="tw-w-full tw-flex tw-items-center tw-gap-[7px]">
                          {postAuthorAvatar(35)}
                          <div className="tw-flex tw-min-w-0 tw-flex-col tw-items-start tw-gap-[2px]">
                            <div className="tw-text-left tw-flex tw-flex-wrap tw-items-baseline">
                              <span
                                style={{ cursor: author ? "pointer" : "default" }}
                                className="cl-feed-card__title tw-break-keep cl-text-body tw-font-semibold tw-select-none tw-border-solid tw-border-transparent tw-border-[0px] tw-border-b-[1px]"
                                onClick={() => {
                                  if (!author) return;
                                  if (author.type === "realm") {
                                    navigate(author.details.type === "community"
                                      ? communityProfilePath({ slug: author.details.slug, realm_id: author.details.realm_id || author.details.id })
                                      : `/${author.details.slug}`);
                                    return;
                                  }
                                  navigate(
                                    `/${author.details.username}`,
                                  );
                                }}
                              >
                                <ContributionName entity={author} />
                              </span>
                              &nbsp;
                              <PostDestination post={postState} />
                            </div>
                            <span className="cl-text-caption">
                              {/* PostItem's own expanded view - the same post
                                  as the collapsed header above, so the same
                                  audience. */}
                              <PostPrivacyIcon
                                community={postState.community}
                                status={postState.privacy_status}
                              />
                              {dateposted}
                              {(postState.is_edited || postState.updated_at) && <span className="cl-post-edited">· Edited</span>}
                            </span>
                          </div>
                        </div>
                        {authentication.auth && (
                          <PostOptions
                            post={postState}
                            onTaggingChange={(tagging) =>
                              setpostState((prev) => ({ ...prev, tagging }))
                            }
                            onProcess={() => {
                              setisProcessing(true);
                            }}
                            onFinish={(type: string) => {
                              switch (type) {
                                case "deleted":
                                  setpostState((prev) => ({
                                    ...prev,
                                    deleted_at: true,
                                    deleted_by: true,
                                  }));
                                  break;
                                case "archived":
                                  setpostState((prev) => ({
                                    ...prev,
                                    is_archived: true,
                                  }));
                                  break;
                                case "unarchived":
                                  setpostState((prev) => ({
                                    ...prev,
                                    is_archived: false,
                                  }));
                                  setisProcessing(false);
                                  setisRestored(true);
                                  break;
                                default:
                                  setisProcessing(false);
                                  break;
                              }
                            }}
                            onError={() => {
                              setisProcessing(false);
                            }}
                          />
                        )}
                        <button
                          onClick={() => {
                            settogglePostCarousel(false);
                          }}
                          className="tw-w-[25px] tw-h-[20px] tw-border-none tw-bg-transparent tw-cursor-pointer"
                        >
                          <IoMdClose
                            style={{ fontSize: "17px", color: "var(--text)" }}
                          />
                        </button>
                      </div>
                      <div
                        className={`tw-w-full tw-px-[25px] tw-flex tw-flex-col tw-items-center tw-gap-[10px] tw-min-h-[35px] tw-justify-center`}
                      >
                        <div
                          ref={textContainerRef}
                          className={`tw-w-full tw-flex tw-justify-center ${minimizedCaption
                            ? "tw-max-h-[120px]"
                            : "tw-max-h-none"
                            } tw-overflow-y-hidden`}
                        >
                          <span
                            ref={textRef}
                            className={`cl-text-body tw-text-left c1`}
                            {...hashtagHandlers}
                            dangerouslySetInnerHTML={{ __html: captionHtml }}
                          />
                        </div>
                        {postState.link_preview && (
                          <LinkPreviewCard
                            preview={postState.link_preview}
                            variant="display"
                          />
                        )}
                        {minimizedCaption && (
                          <button
                            onClick={() => {
                              setminimizedCaption(false);
                            }}
                            className={`cl-feed-card__toggle cl-text-caption tw-text-left tw-bg-transparent tw-p-[5px] tw-border-none tw-cursor-pointer tw-rounded-[4px]`}
                          >
                            Expand
                          </button>
                        )}
                        {!minimizedCaption &&
                          caption.length >= 600 && (
                            <button
                              onClick={() => {
                                setminimizedCaption(true);
                              }}
                              className={`cl-feed-card__toggle cl-text-caption tw-text-left tw-bg-transparent tw-p-[5px] tw-border-none tw-cursor-pointer tw-rounded-[4px]`}
                            >
                              See less
                            </button>
                          )}
                        {eventContent}
                        {postState.is_shared &&
                          references.map((mpu: any, i: number) => {
                            return (
                              <LoadedPostItem key={i} postID={mpu.reference} readOnly={readOnly} />
                            );
                          })}
                      </div>
                      <div className="tw-w-full tw-px-[25px] tw-mt-[10px] tw-pb-[5px]">
                        <div className="tw-w-full tw-flex tw-flex-col tw-items-center tw-gap-[0px] tw-justify-center">
                          <motion.div
                            initial={{
                              height: toggleActivityCounts > 0 ? "auto" : "0px",
                              paddingTop:
                                toggleActivityCounts > 0 ? "5px" : "0px",
                            }}
                            animate={{
                              height: toggleActivityCounts > 0 ? "auto" : "0px",
                              paddingTop:
                                toggleActivityCounts > 0 ? "5px" : "0px",
                            }}
                            className="tw-w-full tw-flex tw-flex-row tw-gap-[15px] tw-items-center tw-overflow-hidden"
                          >
                            <div className="tw-flex tw-flex-row">
                              {(reactionPreview ?? [])
                                .filter((flt) => flt.count > 0)
                                .map((mp, i) => {
                                  if (emojilist.length > 0) {
                                    return (
                                      <span key={i} className="-tw-mr-[10px]">
                                        {
                                          emojilist.filter(
                                            (flt) => flt.emoji_id === mp.emoji,
                                          )[0].emoji_content
                                        }
                                      </span>
                                    );
                                  }
                                })}
                            </div>
                            <div className="tw-w-full tw-flex tw-justify-between tw-items-center">
                              {total_reactions > 0 && (
                                <span className="cl-text-caption tw-text-[var(--text-2)]">
                                  {total_reactions}{" "}
                                  {total_reactions === 1
                                    ? " reaction"
                                    : " reactions"}
                                </span>
                              )}
                              <div className="tw-flex tw-gap-[10px] tw-items-center">
                                {commentsCount > 0 && (
                                  <span className="cl-text-caption tw-text-[var(--text-2)]">
                                    {commentsCount}{" "}
                                    {commentsCount === 1
                                      ? " comment"
                                      : " comments"}
                                  </span>
                                )}
                                {shareCount > 0 && (
                                  <span className="cl-text-caption tw-text-[var(--text-2)]">
                                    {shareCount}{" "}
                                    {shareCount === 1 ? " share" : " shares"}
                                  </span>
                                )}
                              </div>
                            </div>
                          </motion.div>
                          <hr className="cl-feed-card__divider tw-w-full tw-mb-[5px] tw-z-[0]" />
                          <div className="tw-flex tw-flex-row tw-flex-wrap tw-w-full tw-justify-evenly tw-items-center">
                            {canInteract && (
                              <button
                                aria-label="React"
                                onMouseEnter={() => {
                                  settoggleEmojis(true);
                                  if (timeoutRef.current) {
                                    clearTimeout(timeoutRef.current);
                                    timeoutRef.current = null;
                                  }
                                }}
                                onMouseLeave={() => {
                                  timeoutRef.current = setTimeout(() => {
                                    settoggleEmojis(false);
                                  }, 700);
                                }}
                                disabled={emojiLoading}
                                className="cl-feed-card__action tw-relative tw-inline-block tw-bg-transparent tw-flex-col tw-flex-1 tw-justify-center tw-items-center tw-border-0 tw-w-[40px] tw-h-[30px] tw-cursor-pointer tw-rounded-[5px]"
                              >
                                <motion.div
                                  className="cl-feed-card__reaction-popover tw-absolute tw-min-h-[50px] tw-h-full tw-rounded-full tw-shadow-lg tw-bottom-[calc(100%+15px)]"
                                  initial={{
                                    scale: 0,
                                  }}
                                  animate={{
                                    scale: toggleEmojis ? 1 : 0,
                                  }}
                                >
                                  <PostEmojis
                                    community={postState.community}
                                    viewerReactionIsAnonymous={postState.entity_reaction_is_anonymous}
                                    post_id={postState.post_id}
                                    reaction={postState.entity_reaction}
                                    onProcessEmojiSelection={
                                      onProcessEmojiSelection
                                    }
                                    onSuccessEmojiSelection={
                                      onSuccessEmojiSelection
                                    }
                                  />
                                </motion.div>
                                {postState.entity_reaction ? (
                                  <div className="tw-text-[25px] tw-flex-1 tw-justify-center tw-items-center -tw-mt-[6px]">
                                    {emojilist.length > 0 &&
                                      (emojilist.filter(
                                        (flt: Emoji) =>
                                          flt.emoji_id ===
                                          postState.entity_reaction,
                                      )[0].emoji_content ??
                                        "...")}
                                  </div>
                                ) : (
                                  <BiLike
                                    style={{
                                      fontSize: "25px",
                                      color: "var(--text-2)",
                                    }}
                                  />
                                )}
                              </button>
                            )}
                            <button className="cl-feed-card__action tw-bg-transparent tw-flex tw-flex-1 tw-justify-center tw-items-center tw-border-0 tw-w-[40px] tw-h-[30px] tw-cursor-pointer tw-rounded-[5px]">
                              <PiChatCircle
                                style={{
                                  fontSize: "25px",
                                  color: "var(--text-2)",
                                }}
                              />
                            </button>
                            {authentication.auth && (
                              <SharePostButton
                                onShareToFeed={() =>
                                  settoggleNewPostModal({
                                    toggle: true,
                                    withImage: false,
                                  })
                                }
                                onSendInMessage={() =>
                                  settoggleSendPostModal(true)
                                }
                                onAddToMoment={() =>
                                  settoggleAddToMoment(true)
                                }
                              />
                            )}
                            {isOwnPost && (
                              <button className="cl-feed-card__action tw-bg-transparent tw-flex tw-flex-1 tw-justify-center tw-items-center tw-border-0 tw-w-[40px] tw-h-[30px] tw-cursor-pointer tw-rounded-[5px]">
                                <BsPinMap
                                  style={{
                                    fontSize: "22px",
                                    color: "var(--text-2)",
                                  }}
                                />
                              </button>
                            )}
                            <CommunityInteractionMenu post={postState} />
                          </div>
                        </div>
                      </div>
                      <div
                        className={
                          postState.is_shared
                            ? "custom:tw-overflow-y-hidden"
                            : "custom:tw-overflow-y-auto"
                        }
                      >
                        {comments}
                      </div>
                    </div>
                    {/* <div className="tw-h-[15px]" /> */}
                  </div>
                }
              />
            )}
            {references.length > 0 && !postState.is_shared && (
              <div
                className={`cl-feed-card__media-grid tw-w-[calc(100%+40px)] tw-flex tw-flex-row tw-flex-wrap tw-gap-[2px] ${
                  // A lone photo or video is as tall as its own shape; the
                  // grid's floor would pad a landscape one out with empty space.
                  references.length === 1 &&
                    /image|video/.test(references[0].reference_media_type)
                    ? ""
                    : "tw-min-h-[400px]"
                  }`}
              >
                {" "}
                {/**tw-bg-[var(--surface-2)]*/}
                {references.map((mpu: IReference, i: number) => {
                  if (i <= 3) {
                    if (mpu.reference_media_type.includes("image")) {
                      if (references.length === 1) {
                        // Alone, a photo spans the card at its own height (up
                        // to a cap), rather than a fixed 500px-tall crop.
                        return (
                          <FittedPostMedia
                            key={mpu.reference_id}
                            kind="image"
                            src={mpu.reference}
                            onClick={() => {
                              if (!isSharePreview && !postState.is_archived) {
                                settogglePostCarousel(true);
                              }
                            }}
                          />
                        );
                      } else {
                        return (
                          <div
                            onClick={() => {
                              if (!isSharePreview && !postState.is_archived) {
                                settogglePostCarousel(true);
                              }
                            }}
                            key={mpu.reference_id}
                            className="tw-flex tw-h-[400px] tw-flex-1 tw-bg-[var(--surface-2)] tw-min-w-[100px] lg:tw-min-w-[200px]"
                          >
                            <CachedImage
                              src={mpu.reference}
                              className="tw-w-full tw-h-full tw-object-cover"
                            />
                          </div>
                        );
                      }
                    } else if (mpu.reference_media_type.includes("video")) {
                      if (references.length === 1) {
                        // Alone, a video spans the card at its own height (up
                        // to a cap), rather than the grid's 400px tile.
                        return (
                          <FittedPostMedia
                            key={mpu.reference_id}
                            kind="video"
                            src={mpu.reference}
                            autoPlay={feedCard ? canAutoPlay : !isSharePreview}
                            feedCard={feedCard}
                          />
                        );
                      }
                      // In a grid it waits for a click, as on mobile: only a
                      // post's lone video plays by itself.
                      return (
                        <div
                          key={mpu.reference_id}
                          className="tw-flex tw-h-[400px] tw-flex-1 tw-bg-[var(--surface-2)] tw-min-w-[100px] lg:tw-min-w-[200px]"
                        >
                          <VideoPlayer
                            src={mpu.reference}
                            className="tw-w-full tw-h-full"
                            videoClassName="tw-w-full tw-h-full tw-object-cover"
                          />
                        </div>
                      );
                    }
                  }
                })}
                {references.length > 4 && (
                  <div
                    onClick={() => {
                      settogglePostCarousel(true);
                    }}
                    className="tw-flex tw-max-h-[400px] tw-flex-1 tw-bg-[var(--surface-2)] tw-min-w-[200px]"
                  >
                    <div className="tw-cursor-pointer tw-select-none tw-relative tw-h-full tw-w-full tw-bg-[var(--surface-2)] tw-opacity-[0.85] tw-top-0 tw-left-0 tw-z-[1] tw-flex tw-items-center tw-justify-center">
                      <div>
                        <span className="tw-text-[var(--text)] tw-font-Inter tw-font-semibold cl-text-display-xl">
                          + {references.length - 4}
                        </span>
                      </div>
                    </div>
                    {references[4].reference_media_type ===
                      "image" ? (
                      <CachedImage
                        src={references[4].reference}
                        className="tw-w-full tw-h-full tw--ml-[100%] tw-object-cover"
                      />
                    ) : (
                      <video
                        src={references[4].reference}
                        className="tw-w-full tw-h-full tw--ml-[100%]"
                      />
                    )}
                  </div>
                )}
              </div>
            )}
            {postState.is_shared &&
              references.map((mpu: any, i: number) => {
                return (
                  <LoadedPostItem
                    key={i}
                    postID={mpu.reference}
                    readOnly={readOnly}
                    sharedFeedCard={canAutoPlay && references.length === 1 ? feedCard : undefined}
                  />
                );
              })}
          </div>
          {!readOnly && !isSharePreview && !postState.is_archived && (
            <div className="tw-w-full tw-flex tw-flex-col tw-items-center tw-gap-[0px] tw-justify-center">
              <motion.div
                initial={{
                  height: toggleActivityCounts > 0 ? "auto" : "0px",
                  paddingTop: toggleActivityCounts > 0 ? "5px" : "0px",
                }}
                animate={{
                  height: toggleActivityCounts > 0 ? "auto" : "0px",
                  paddingTop: toggleActivityCounts > 0 ? "5px" : "0px",
                }}
                className="tw-w-full tw-flex tw-flex-row tw-gap-[15px] tw-items-center tw-overflow-hidden"
              >
                <div className="tw-flex tw-flex-row">
                  {(reactionPreview ?? [])
                    .filter((flt) => flt.count > 0)
                    .map((mp, i) => {
                      if (emojilist.length > 0) {
                        return (
                          <span key={i} className="-tw-mr-[10px]">
                            {
                              emojilist.filter(
                                (flt) => flt.emoji_id === mp.emoji,
                              )[0].emoji_content
                            }
                          </span>
                        );
                      }
                    })}
                </div>
                <div className="tw-w-full tw-flex tw-justify-between tw-items-center">
                  {total_reactions > 0 && (
                    <span className="cl-text-caption tw-text-[var(--text-2)]">
                      {total_reactions}{" "}
                      {total_reactions === 1 ? " reaction" : " reactions"}
                    </span>
                  )}
                  <div className="tw-flex tw-gap-[10px] tw-items-center">
                    {commentsCount > 0 && (
                      <span className="cl-text-caption tw-text-[var(--text-2)]">
                        {commentsCount}{" "}
                        {commentsCount === 1 ? " comment" : " comments"}
                      </span>
                    )}
                    {shareCount > 0 && (
                      <span className="cl-text-caption tw-text-[var(--text-2)]">
                        {shareCount} {shareCount === 1 ? " share" : " shares"}
                      </span>
                    )}
                  </div>
                </div>
              </motion.div>
              <hr className="cl-feed-card__divider tw-w-full tw-mb-[5px] tw-z-[0]" />
              <div className="tw-flex tw-flex-row tw-flex-wrap tw-w-full tw-justify-evenly tw-items-center">
                {canInteract && (
                  <button
                    aria-label="React"
                    onMouseEnter={() => {
                      settoggleEmojis(true);
                      if (timeoutRef.current) {
                        clearTimeout(timeoutRef.current);
                        timeoutRef.current = null;
                      }
                    }}
                    onMouseLeave={() => {
                      timeoutRef.current = setTimeout(() => {
                        settoggleEmojis(false);
                      }, 700);
                    }}
                    disabled={emojiLoading}
                    className="cl-feed-card__action tw-relative tw-inline-block tw-bg-transparent tw-flex-col tw-flex-1 tw-justify-center tw-items-center tw-border-0 tw-w-[40px] tw-h-[30px] tw-cursor-pointer tw-rounded-[5px]"
                  >
                    <motion.div
                      className="cl-feed-card__reaction-popover tw-absolute tw-min-h-[50px] tw-h-full tw-rounded-full tw-shadow-lg tw-bottom-[calc(100%+15px)]"
                      initial={{
                        scale: 0,
                      }}
                      animate={{
                        scale: toggleEmojis ? 1 : 0,
                      }}
                    >
                      <PostEmojis
                        community={postState.community}
                        viewerReactionIsAnonymous={postState.entity_reaction_is_anonymous}
                        post_id={postState.post_id}
                        reaction={postState.entity_reaction}
                        onProcessEmojiSelection={onProcessEmojiSelection}
                        onSuccessEmojiSelection={onSuccessEmojiSelection}
                      />
                    </motion.div>
                    {postState.entity_reaction ? (
                      <div className="tw-text-[25px] tw-flex-1 tw-justify-center tw-items-center -tw-mt-[6px]">
                        {emojilist.length > 0 &&
                          (emojilist.filter(
                            (flt: Emoji) =>
                              flt.emoji_id === postState.entity_reaction,
                          )[0].emoji_content ??
                            "...")}
                      </div>
                    ) : (
                      <BiLike
                        style={{ fontSize: "25px", color: "var(--text-2)" }}
                      />
                    )}
                  </button>
                )}
                <button
                  onClick={() => {
                    settogglePostCarousel(true);
                  }}
                  className="cl-feed-card__action tw-bg-transparent tw-flex tw-flex-1 tw-justify-center tw-items-center tw-border-0 tw-w-[40px] tw-h-[30px] tw-cursor-pointer tw-rounded-[5px]"
                >
                  <PiChatCircle
                    style={{ fontSize: "25px", color: "var(--text-2)" }}
                  />
                </button>
                {authentication.auth && (
                  <SharePostButton
                    onShareToFeed={() =>
                      settoggleNewPostModal({ toggle: true, withImage: false })
                    }
                    onSendInMessage={() => settoggleSendPostModal(true)}
                    onAddToMoment={() => settoggleAddToMoment(true)}
                  />
                )}
                {isOwnPost && (
                  <button className="cl-feed-card__action tw-bg-transparent tw-flex tw-flex-1 tw-justify-center tw-items-center tw-border-0 tw-w-[40px] tw-h-[30px] tw-cursor-pointer tw-rounded-[5px]">
                    <BsPinMap
                      style={{ fontSize: "22px", color: "var(--text-2)" }}
                    />
                  </button>
                )}
                <CommunityInteractionMenu post={postState} />
              </div>
            </div>
          )}
        </div>
      )}
      {conversationFooter}
    </div>
  );
}

export default PostItem;

