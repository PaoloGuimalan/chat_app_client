import { ContributionAvatar, ContributionName } from "@/app/reusables/ContributionAuthor";
import { contributionAuthor, ownsContribution } from "@/reusables/hooks/contributionIdentity";
import PostDestination from "@/app/reusables/PostDestination";
import { communityProfilePath } from "@/reusables/routing/communityPaths";
import CommunityInteractionMenu from "@/app/reusables/CommunityInteractionMenu";
/* eslint-disable @typescript-eslint/no-explicit-any */
import CachedImage from "@/app/reusables/cachers/CachedImage";
import {
  AuthenticationInterface,
  Emoji,
  IPost,
  IReference,
} from "@/reusables/vars/interfaces";

import { useSelector } from "react-redux";
import { Dispatch, SetStateAction, useMemo, useRef, useState } from "react";
import { GetPostPreviewRequest, GetReactionTotalRequest } from "@/reusables/hooks/requests";
import PostComment from "@/app/widgets/items/PostComment";
import LinkPreviewCard from "@/app/reusables/LinkPreviewCard";
import Modal from "@/app/reusables/Modal";
import { Carousel } from "react-responsive-carousel";

import PostOptions from "./PostOptions";
import { IoMdClose } from "react-icons/io";
import { timeSince } from "@/reusables/hooks/reusable";
import PostPrivacyIcon from "@/app/reusables/PostPrivacyIcon";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import LoadedPostItem from "./LoadedPostItem";
import { EventAnnouncement } from "@/app/calendar/EventAnnouncement";
import { motion } from "framer-motion";
import PostEmojis from "@/app/reusables/PostEmojis";
import { BiLike } from "react-icons/bi";
import { PiChatCircle } from "react-icons/pi";
import SharePostButton from "./SharePostButton";
import SendPostModal from "@/app/widgets/modals/CreatePost/SendPostModal";
import CreateMomentModal from "@/app/tabs/moments/CreateMomentModal";
import { BsPinMap } from "react-icons/bs";
import VideoPlayer from "@/app/reusables/VideoPlayer";
import { useCommunityPostAccess } from "@/reusables/hooks/useCommunityPostAccess";
import { usePostUpdate } from "@/reusables/hooks/postUpdates";

interface PostPreviewModalProps {
  post: IPost;
  /** Owns the post state so reaction/option updates survive modal close
   *  (e.g. the share composer reads it as sharePreviewData afterwards). */
  setPost: Dispatch<SetStateAction<IPost | null>>;
  onClose: () => void;
  /** Share button - parent closes this modal and opens its NewPostModal. */
  onShare: () => void;
  /** Extra hook after the default deleted/archived/unarchived state updates
   *  (SavedPostItem flips its "restored" overlay on "unarchived"). */
  onOptionFinish?: (type: string) => void;
  /**
   * Render the SAME layout as a page instead of an overlay.
   *
   * Only the `<Modal>` wrapper is skipped - the shell below, and everything
   * inside it, is identical. That is the point: `/post/:postID` should look
   * like this view, not like a differently-built page that happens to show the
   * same post, and duplicating this layout would leave two of them to keep in
   * step.
   *
   * Defaults to false, so every existing caller (search, saved posts) is
   * untouched and still gets the modal.
   */
  asPage?: boolean;
}

// The full "view post" experience - media carousel + author header +
// reactions + comments - extracted verbatim from SavedPostItem so any
// surface (saved posts, search results, ...) opens posts identically.
function PostPreviewModal({
  post,
  setPost,
  onClose,
  onShare,
  onOptionFinish,
  asPage = false,
}: PostPreviewModalProps) {
  const authentication: AuthenticationInterface = useSelector(
    (state: any) => state.authentication,
  );
  const emojilist: Emoji[] = useSelector((state: any) => state.emojilist);
  const navigate = useNavigate();
  const location = useLocation();
  const caption = post.caption ?? "";
  const references = post.references ?? [];
  const canInteract = authentication.auth &&
    (!post.community?.is_private || post.community.is_member);

  const [minimizedCaption, setminimizedCaption] = useState<boolean | null>(
    null,
  );
  const [toggleEmojis, settoggleEmojis] = useState<boolean>(false);
  const [emojiLoading, setemojiLoading] = useState<boolean>(false);
  const [sendingPost, setSendingPost] = useState<boolean>(false);
  const [addingToMoment, setAddingToMoment] = useState<boolean>(false);

  const textRef = useRef<HTMLSpanElement | null>(null);
  const textContainerRef = useRef<HTMLDivElement | null>(null);

  const author = contributionAuthor(post);
  const isOwnPost = ownsContribution(post, authentication.user.entity_id);
  const dateposted = timeSince(new Date(post.date_posted));
  const communityAccessible = useCommunityPostAccess(post, setPost);
  usePostUpdate(post, patch => setPost(previous => previous ? { ...previous, ...patch } : previous));

  const onProcessEmojiSelection = (emoji_id: string) => {
    settoggleEmojis(false);
    setemojiLoading(true);
    setPost((prev: IPost | null) => {
      if (prev) {
        return {
          ...prev,
          entity_reaction: emoji_id,
        };
      }

      return prev;
    });
  };

  const onSuccessEmojiSelection = (isReactionProcessed: boolean) => {
    setemojiLoading(false);

    if (!isReactionProcessed) {
      setPost(post);

      return;
    }

    RefreshReactionTotalsProcess();
    if (post.community) GetPostPreviewRequest({ postID: post.post_id }).then(result => setPost(result)).catch(() => { });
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
    GetReactionTotalRequest(post.post_id)
      .then((response) => {
        setPost((prev: IPost | null) => {
          if (prev) {
            return {
              ...prev,
              preview: response,
            };
          }
          return prev;
        });
      })
      .catch((err) => {
        console.log(err);
      });
  };

  const toggleActivityCounts = useMemo(() => {
    const reactionsCount = (post.preview ?? []).reduce(
      (sum, item) => sum + item.count,
      0,
    );
    const activityCount = (post.score?.comments_count ?? 0) + (post.score?.shares_count ?? 0);

    return reactionsCount + activityCount;
  }, [post]);

  const total_reactions = useMemo(() => {
    return (post.preview ?? []).reduce((sum, item) => sum + item.count, 0);
  }, [post]);

  const commentsCount = useMemo(() => {
    return post.score?.comments_count ?? 0;
  }, [post]);
  const shareCount = useMemo(() => {
    return post.score?.shares_count ?? 0;
  }, [post]);

  // The shell, built once and then either portaled into an overlay or returned
  // as-is.
  //
  // As a PAGE it always covers the full width - there is no case where a page
  // should stop short and leave the viewport ruled off down both sides. The
  // caps below exist to stop a floating DIALOG growing into a page-sized panel,
  // which is not a problem a page has.
  //
  // Nothing inside stretches with it: the reading column keeps its own cap (see
  // the details pane), and with media the carousel takes the slack while the
  // details pane stays at its fixed side width.
  const shellMaxWidth = asPage
    ? "none"
    : references.length > 0
      ? post.is_shared
        ? window.innerWidth >= 842
          ? "600px"
          : "none"
        : "1400px"
      : window.innerWidth >= 842
        ? "600px"
        : "none";

  // A post with nothing to show BESIDE the text - no attachments, or a share,
  // whose "media" is the quoted post rendered inline in the details column -
  // has no second pane. Its reading column is therefore the only thing on the
  // page and needs its own cap; with media, the column is already bounded as a
  // side pane and the carousel absorbs the extra width instead.
  const isTextOnly = references.length === 0 || post.is_shared;
  const capsReadingColumn = asPage && isTextOnly;

  const shell = (
    <div
      style={{ maxWidth: shellMaxWidth }}
      className={`cl-feed-card cl-feed-card__modal-shell ${asPage
        ? "cl-feed-card__modal-shell--page tw-w-full tw-h-full tw-rounded-[0px] tw-max-h-full tw-mx-auto"
        : "custom:tw-rounded-[7px] tw-rounded-[0px] custom:tw-w-[95%] custom:tw-h-[95%] tw-w-[100%] tw-h-[100%] custom:tw-max-h-[800px] tw-max-h-full"
        } tw-flex tw-flex-row tw-flex-wrap ${post.is_shared || references.length === 0
          ? ""
          : "custom:tw-overflow-hidden"
        } tw-overflow-auto ${window.innerWidth >= 842 ? "x-scroll" : "t-scroll"}`}
    >
      {!post.is_shared && (
        <Carousel
          className="tw-bg-[var(--surface-2)] tw-w-full tw-h-full tw-flex-1 tw-min-w-[350px]"
          showIndicators={false}
          showThumbs={false}
        >
          {references.map((mpr: IReference) => {
            if (mpr.reference_media_type.includes("image")) {
              return (
                <div
                  key={mpr.reference_id}
                  className="tw-h-full tw-bg-[var(--surface-2)]"
                >
                  <CachedImage
                    src={mpr.reference}
                    className="tw-w-full tw-h-full tw-object-contain"
                  />
                </div>
              );
            } else if (mpr.reference_media_type.includes("video")) {
              return (
                <div
                  key={mpr.reference_id}
                  className="tw-h-full tw-max-h-full tw-bg-[var(--surface-2)]"
                >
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
        // The SHELL covers the page (see shellMaxWidth), but the reading
        // column does not: it keeps the width it had when the shell was
        // capped, and centres inside the wider container. Stretching the
        // text and comments across a 2560px monitor is not what covering
        // the page was for.
        //
        // Expressed as a CLASS, and as the only max-width class on the
        // element, because tailwind.config.js sets `important: true` -
        // every utility carries !important, so an inline style loses to
        // `custom:tw-max-w-full` and emitting both would leave the winner
        // to stylesheet order. The `custom:` variant (842px) is the same
        // breakpoint the old shell cap used, so narrow screens stay
        // unbounded exactly as before.
        className={`tw-flex tw-flex-1 tw-max-w-full ${capsReadingColumn
          ? "custom:tw-max-w-[600px] tw-mx-auto"
          : references.length > 0
            ? post.is_shared
              ? "custom:tw-max-w-full"
              : "custom:tw-max-w-[460px]"
            : "custom:tw-max-w-full"
          } tw-min-w-[350px] cl-feed-card__modal-side ${asPage ? "cl-feed-card__modal-side--page" : ""
          } tw-flex-col tw-pb-[10px] ${post.is_shared || references.length === 0
            ? ""
            : "custom:tw-h-full"
          }`}
      >
        <div className="tw-w-[calc(100%-0px)] tw-p-[25px] tw-flex tw-justify-between">
          <div className="tw-w-full tw-flex tw-items-center tw-gap-[7px]">
            <ContributionAvatar entity={author} size={35} />
            <div className="tw-flex tw-min-w-0 tw-flex-col tw-items-start tw-gap-[2px]">
              <div className="tw-text-left tw-flex tw-flex-wrap tw-items-baseline">
                <span
                  className="cl-feed-card__title tw-break-keep cl-text-body tw-font-semibold tw-select-none tw-cursor-pointer tw-border-solid tw-border-transparent tw-border-[0px] tw-border-b-[1px]"
                  onClick={() => {
                    if (!author) return;
                    if (author.type !== "user") {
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
                <PostDestination post={post} />
              </div>
              <span className="cl-text-caption">
                <PostPrivacyIcon community={post.community} status={post.privacy_status} />
                {dateposted}
                {(post.is_edited || post.updated_at) && <span className="cl-post-edited" title={post.updated_at ? `Edited ${new Date(post.updated_at).toLocaleString()}` : "Edited"}>· Edited</span>}
              </span>
            </div>
          </div>
          {authentication.auth && (
            <PostOptions
              post={post}
              onTaggingChange={(tagging) =>
                setPost((prev) => (prev ? { ...prev, tagging } : prev))
              }
              onProcess={() => { }}
              onFinish={(type: string) => {
                switch (type) {
                  case "deleted":
                    setPost((prev) => {
                      if (prev) {
                        return {
                          ...prev,
                          deleted_at: true,
                          deleted_by: true,
                        };
                      }

                      return prev;
                    });
                    break;
                  case "archived":
                    setPost((prev) => {
                      if (prev) {
                        return {
                          ...prev,
                          is_archived: true,
                        };
                      }

                      return prev;
                    });
                    break;
                  case "unarchived":
                    setPost((prev) => {
                      if (prev) {
                        return {
                          ...prev,
                          is_archived: false,
                        };
                      }

                      return prev;
                    });
                    break;
                  default:
                    break;
                }
                onOptionFinish?.(type);
              }}
              onError={() => { }}
            />
          )}
          {/* Dismissing is a MODAL action: as a page there is nothing
                  underneath to dismiss to, and the rail already carries the way
                  home - so the slot is simply empty here rather than holding a
                  second one. */}
          {!asPage && (
            <button
              onClick={onClose}
              className="tw-w-[25px] tw-h-[20px] tw-border-none tw-bg-transparent tw-cursor-pointer"
            >
              <IoMdClose style={{ fontSize: "17px", color: "var(--text)" }} />
            </button>
          )}
        </div>
        <div
          className={`tw-w-[calc(100%-0px)] tw-pl-[25px] tw-pr-[25px] tw-flex tw-flex-col tw-items-center tw-gap-[10px] tw-min-h-[35px] tw-justify-center`}
        >
          <div
            ref={textContainerRef}
            className={`tw-w-full tw-flex tw-justify-center ${minimizedCaption ? "tw-max-h-[120px]" : "tw-max-h-none"
              } tw-overflow-y-hidden`}
          >
            <span ref={textRef} className={`cl-text-body tw-text-left c1`}>
              {caption}
            </span>
          </div>
          {/* Same renderer the profile feed uses, so a link in a post
                  shows its preview card here instead of a bare URL. */}
          {post.link_preview && (
            <LinkPreviewCard preview={post.link_preview} variant="display" />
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
          {post.content_type === "event" && (post.event ? <EventAnnouncement event={post.event} /> :
            <div className="cl-event-unavailable">Event unavailable</div>)}
          {post.is_shared &&
            references.map((mpu: any, i: number) => {
              return <LoadedPostItem key={i} postID={mpu.reference} />;
            })}
        </div>
        <div className="tw-w-[calc(100%-0px)] tw-pl-[25px] tw-pr-[25px] tw-mt-[10px] tw-pb-[5px]">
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
                {(post.preview ?? [])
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
              {canInteract && <button
                aria-label="React"
                onMouseEnter={() => {
                  settoggleEmojis(true);
                }}
                onMouseLeave={() => {
                  settoggleEmojis(false);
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
                    community={post.community}
                    viewerReactionIsAnonymous={post.entity_reaction_is_anonymous}
                    post_id={post.post_id}
                    reaction={post.entity_reaction}
                    onProcessEmojiSelection={onProcessEmojiSelection}
                    onSuccessEmojiSelection={onSuccessEmojiSelection}
                  />
                </motion.div>
                {post.entity_reaction ? (
                  <div className="tw-text-[25px] tw-flex-1 tw-justify-center tw-items-center -tw-mt-[6px]">
                    {emojilist.length > 0 &&
                      (emojilist.filter(
                        (flt: Emoji) => flt.emoji_id === post.entity_reaction,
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
              </button>}
              <button className="cl-feed-card__action tw-bg-transparent tw-flex tw-flex-1 tw-justify-center tw-items-center tw-border-0 tw-w-[40px] tw-h-[30px] tw-cursor-pointer tw-rounded-[5px]">
                <PiChatCircle
                  style={{ fontSize: "25px", color: "var(--text-2)" }}
                />
              </button>
              {/* The same Share menu as a feed card: the repost goes through
                  the parent's composer (onShare); sending into chats and
                  adding to a Moment are handled here, so every surface that
                  opens a post - its page, search, saved posts - gets all three. */}
              <SharePostButton
                onShareToFeed={onShare}
                onSendInMessage={() => setSendingPost(true)}
                onAddToMoment={() => setAddingToMoment(true)}
              />
              {sendingPost && (
                <SendPostModal
                  postID={post.post_id}
                  onClose={() => setSendingPost(false)}
                />
              )}
              {addingToMoment && (
                <CreateMomentModal
                  sharedPost={post}
                  onClose={() => setAddingToMoment(false)}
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
              <CommunityInteractionMenu post={post} />
            </div>
          </div>
        </div>
        <div
          className={
            post.is_shared
              ? "custom:tw-overflow-y-hidden"
              : "custom:tw-overflow-y-auto"
          }
        >
          <PostComment
            community={post.community}
            post_id={post.post_id}
            parent_id={null}
            // This component IS the post-in-full surface - as an overlay
            // here, and as /post/:id when asPage. Both are a single post
            // the reader is sitting on, which is the case a live comment
            // section is for.
            realtime
            // The comment section holds the post's stream (it is the one
            // child mounted on every full-post surface), so a reaction on the
            // POST is reported back up to here, where the post state lives.
            onPostReaction={RefreshReactionTotalsProcess}
            onCommentCountChange={(delta) =>
              setPost((prev: IPost | null) =>
                prev
                  ? {
                    ...prev,
                    score: {
                      ...prev.score,
                      comments_count: Math.max(
                        0,
                        prev.score.comments_count + delta,
                      ),
                    },
                  }
                  : prev,
              )
            }
          />
        </div>
      </div>
    </div>
  );

  const available = communityAccessible && !(post.community && post.approval != null && post.approval !== 1 && !post.read_only);
  if (available && post.content_type === "scene" && !post.read_only && !post.is_archived && !post.deleted_at) {
    return <Navigate to={`/scenes/${encodeURIComponent(post.post_id)}`} state={{ sceneBackTo: location.pathname + location.search + location.hash }} />;
  }
  const content = available ? shell : <div className="cl-community-panel">This post is unavailable. <button onClick={onClose}>Close</button></div>;
  return asPage ? content : <Modal component={content} />;
}

export default PostPreviewModal;

