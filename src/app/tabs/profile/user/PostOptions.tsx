import { ownsContribution } from "@/reusables/hooks/contributionIdentity";
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  DeletePostRequest,
  RemovePostTagRequest,
  SavePostRequest,
  UnsavePostRequest,
  UpdatePostRequest,
} from "@/reusables/hooks/requests";
import {
  AuthenticationInterface,
  IPost,
  ITagging,
} from "@/reusables/vars/interfaces";
import { useEffect, useRef, useState } from "react";
import { BsThreeDots } from "react-icons/bs";
import { GoBookmarkSlashFill } from "react-icons/go";
import { FaArchive, FaUserTag } from "react-icons/fa";
import { IoBookmark } from "react-icons/io5";
import { MdDelete, MdReport, MdEdit, MdOutlinePublic } from "react-icons/md";
import { TbTagOff } from "react-icons/tb";
import { useSelector } from "react-redux";
import { RiInboxUnarchiveFill } from "react-icons/ri";
import ReportModal from "@/app/widgets/modals/ReportModal";
import EditTagsModal from "@/app/widgets/modals/EditTagsModal";
import { notify, notifyRequestError } from "@/reusables/hooks/errormessages";
import { archiveCommunityPost, getCommunity, reviewCommunityPost } from '@/reusables/hooks/communityRequests';
import { publishPostUpdate } from '@/reusables/hooks/postUpdates';
import ReviewReasonModal from '@/app/widgets/modals/ReviewReasonModal';
import type { RealmCapabilities } from '@/reusables/vars/realmApprovals';
import { useLocation, useNavigate } from "react-router-dom";
import EditPost from "@/app/widgets/modals/EditPost/EditPost";
import ChangePostAudience from "@/app/widgets/modals/EditPost/ChangePostAudience";
import { createPortal } from "react-dom";
import { useScopedPortalRoot } from "@/reusables/hooks/useScopedPortalRoot";

function PostOptions({
  post,
  onProcess,
  onFinish,
  onError,
  onTaggingChange,
  saveAction,
}: {
  post: IPost;
  onProcess: () => void;
  onFinish: (type: string) => void;
  onError: () => void;
  /** The tags left after one was removed, so the post can redraw "is with". */
  onTaggingChange?: (tagging: ITagging[]) => void;
  /** Scenes use the same save state for the rail and options menu. */
  saveAction?: { toggle: () => void; pending: boolean };
}) {
  const authentication: AuthenticationInterface = useSelector(
    (state: any) => state.authentication,
  );

  const [isOptionsToggled, setisOptionsToggled] = useState<boolean>(false);
  const [postState, setpostState] = useState<IPost>(post);
  const [isSaving, setisSaving] = useState<boolean>(false);
  const [isReportOpen, setisReportOpen] = useState<boolean>(false);
  const [isEditTagsOpen, setisEditTagsOpen] = useState<boolean>(false);
  const [editing, setEditing] = useState(false);
  const [changingAudience, setChangingAudience] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const token = localStorage.getItem("authtoken") || "";
  const [communityActions, setCommunityActions] = useState<RealmCapabilities | null>(null);
  const [takedown, setTakedown] = useState<{ realmId: string; postId: string; version: string; token: string } | null>(null);
  const [reason, setReason] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const reviewMutation = useRef(false);
  useEffect(() => {
    if (!isOptionsToggled || !post.community || post.read_only) return;
    let active = true;
    getCommunity(post.community.realm_id).then(response => {
      if (active && token === localStorage.getItem('authtoken')) setCommunityActions(response.result.capabilities ?? {});
    }).catch(error => {
      if (active && token === localStorage.getItem('authtoken')) notifyRequestError(error, 'We couldn’t load community actions.');
    });
    return () => { active = false; };
  }, [isOptionsToggled, post.community?.realm_id, post.read_only, token]);
  useEffect(() => {
    setpostState(previous => ({
      ...post,
      is_saved: previous.post_id === post.post_id ? previous.is_saved : post.is_saved,
    }));
  }, [post]);
  useEffect(() => { setEditing(false); setChangingAudience(false); setTakedown(null); setCommunityActions(null); }, [token]);

  // Reporting your own post is meaningless, and the server rejects it anyway
  // (the post resolves to your own entity) - so don't offer it. This is the
  // same ownership check the archive/delete items already use, which covers
  // posts published *as* a page you administer too.
  const isOwnPost = ownsContribution(post, authentication.user.entity_id);
  const communityAuthored = post.community != null && post.entity?.id === post.community.entity_id;
  const canArchiveCommunity = communityAuthored && communityActions?.can_archive_community_posts === true;
  const canTakeDown = !isOwnPost && !communityAuthored && communityActions?.can_take_down_posts === true && (post.approval ?? 1) === 1;
  const isSaved = saveAction ? post.is_saved : postState.is_saved;

  // Tags are entity-keyed, so acting as a page means the PAGE's tag.
  const tagging = (post.tagging ?? []).filter(tag =>
    tag.entity.details.type !== "community" && tag.entity.id !== post.community?.entity_id);
  const isTaggedInPost = tagging.some(
    (tag) => tag.entity.id === authentication.user.entity_id,
  );

  const wrapperRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const portalRoot = useScopedPortalRoot(wrapperRef);
  const [menuPosition, setMenuPosition] = useState({ top: 12, right: 12 });

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node) &&
        !menuRef.current?.contains(event.target as Node)
      ) {
        setisOptionsToggled(false);
      }
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setisOptionsToggled(false);
    };
    const closeOnViewportChange = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node) || !menuRef.current?.contains(target)) {
        setisOptionsToggled(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("scroll", closeOnViewportChange, true);
    window.addEventListener("resize", closeOnViewportChange);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("scroll", closeOnViewportChange, true);
      window.removeEventListener("resize", closeOnViewportChange);
    };
  }, []);

  const DeletePostProcess = () => {
    onProcess();
    setisOptionsToggled(false);
    DeletePostRequest([post.post_id])
      .then(() => {
        onFinish("deleted");
      })
      .catch((err) => {
        onError();
        console.log(err);
        notifyRequestError(err, "We couldn't delete that post.");
      });
  };

  const ArchivePostProcess = (archive_status: boolean) => {
    onProcess();
    setisOptionsToggled(false);
    const request = canArchiveCommunity
      ? archiveCommunityPost(post.community!.realm_id, post.post_id, archive_status)
      : UpdatePostRequest(post.post_id, { is_archived: archive_status });
    request
      .then(() => {
        if (token !== localStorage.getItem('authtoken')) return;
        onFinish(archive_status ? "archived" : "unarchived");
      })
      .catch((err) => {
        if (token !== localStorage.getItem('authtoken')) return;
        onError();
        console.log(err);
        notifyRequestError(
          err,
          archive_status
            ? "We couldn't archive that post."
            : "We couldn't restore that post.",
        );
      });
  };

  const submitTakedown = async () => {
    if (!takedown || !reason.trim() || reviewMutation.current) return;
    const snapshot = takedown;
    if (snapshot.token !== localStorage.getItem('authtoken')) return;
    reviewMutation.current = true; setReviewBusy(true);
    try {
      await reviewCommunityPost(snapshot.realmId, snapshot.postId, { action: 'takedown', expected_approval: 1,
        expected_version: snapshot.version, reason: reason.trim() });
      if (snapshot.token !== localStorage.getItem('authtoken')) return;
      publishPostUpdate({ post_id: snapshot.postId, approval: 2 }, snapshot.token);
      setTakedown(null); onFinish('unapproved'); notify('success', 'Post taken down.');
    } catch (error) {
      if (snapshot.token !== localStorage.getItem('authtoken')) return;
      notifyRequestError(error, 'We couldn’t take down this post.');
      const status = (error as { response?: { status?: number } })?.response?.status;
      if ([401, 403, 404, 409].includes(status ?? 0)) {
        setTakedown(null);
        document.dispatchEvent(new CustomEvent('community-changed', { detail: { realm_id: snapshot.realmId, target_id: snapshot.postId } }));
      }
    } finally { reviewMutation.current = false; if (snapshot.token === localStorage.getItem('authtoken')) setReviewBusy(false); }
  };

  const RemoveMyTagProcess = () => {
    setisOptionsToggled(false);
    RemovePostTagRequest(post.post_id, authentication.user.entity_id)
      .then((remaining) => {
        onTaggingChange?.(remaining);
      })
      .catch((err) => {
        console.log(err);
        notifyRequestError(err, "We couldn't remove your tag.");
      });
  };

  const SavePostProcess = () => {
    setisSaving(true);
    SavePostRequest(post.post_id)
      .then(() => {
        setpostState((prev) => {
          return { ...prev, is_saved: true };
        });
        setisSaving(false);
      })
      .catch((err) => {
        setisSaving(false);
        console.log(err);
        notifyRequestError(err, "We couldn't save that post.");
      });
  };

  const UnsavePostProcess = () => {
    setisSaving(true);
    UnsavePostRequest(post.post_id)
      .then(() => {
        setpostState((prev) => {
          return { ...prev, is_saved: false };
        });
        setisSaving(false);
      })
      .catch((err) => {
        setisSaving(false);
        console.log(err);
        notifyRequestError(err, "We couldn't remove that post from saved.");
      });
  };

  if (post.read_only) return null;
  return (
    <div ref={wrapperRef} className="tw-relative">
      {isOptionsToggled && portalRoot && createPortal(
        <div
          autoFocus
          ref={menuRef}
          style={{
            position: "fixed",
            ...menuPosition,
            zIndex: 10000,
            maxHeight: `calc(100vh - ${menuPosition.top + 12}px)`,
            overflowY: "auto",
          }}
          className="cl-post-options-menu tw-flex tw-flex-col tw-gap-[2px] tw-min-w-[180px] tw-p-[10px] tw-rounded-md tw-border-solid tw-border-[1px] tw-shadow-md"
        >
          {isOwnPost && (!post.on_feed || post.on_feed === "feed") && <>
            <button type="button" className="cl-post-options-button tw-items-center cl-text-caption tw-flex tw-gap-[6px] tw-cursor-pointer tw-p-[7px] tw-font-Inter tw-border-none tw-rounded-sm tw-bg-transparent"
              onClick={() => {
                setisOptionsToggled(false);
                if (window.innerWidth < 800) navigate(`/post/${post.post_id}/edit`, { state: { postEditFrom: location.pathname + location.search } });
                else setEditing(true);
              }}><MdEdit size={16}/><span>Edit post</span></button>
            {!post.community && <button type="button" className="cl-post-options-button tw-items-center cl-text-caption tw-flex tw-gap-[6px] tw-cursor-pointer tw-p-[7px] tw-font-Inter tw-border-none tw-rounded-sm tw-bg-transparent"
              onClick={() => { setisOptionsToggled(false); setChangingAudience(true); }}><MdOutlinePublic size={16}/><span>Change audience</span></button>}
            <div role="separator" style={{ borderTop: "1px solid var(--border)", margin: "5px 0" }} />
          </>}
          {!postState.is_archived &&
            (!isSaved ? (
              <button
                disabled={saveAction?.pending ?? isSaving}
                onClick={saveAction?.toggle ?? SavePostProcess}
                className="cl-post-options-button tw-items-center cl-text-caption tw-flex tw-gap-[2px] tw-cursor-pointer tw-p-[7px] tw-font-Inter tw-border-none tw-rounded-sm tw-bg-transparent"
              >
                <IoBookmark
                  size={15}
                  style={{ marginLeft: "-1px", marginRight: "4px" }}
                />
                <span>Save</span>
              </button>
            ) : (
              <button
                disabled={saveAction?.pending ?? isSaving}
                onClick={saveAction?.toggle ?? UnsavePostProcess}
                className="cl-post-options-button tw-items-center cl-text-caption tw-flex tw-gap-[2px] tw-cursor-pointer tw-p-[7px] tw-font-Inter tw-border-none tw-rounded-sm tw-bg-transparent"
              >
                <GoBookmarkSlashFill
                  size={15}
                  style={{ marginLeft: "-1px", marginRight: "4px" }}
                />
                <span>Unsave</span>
              </button>
            ))}
          {isTaggedInPost && !isOwnPost && (
            <button
              onClick={RemoveMyTagProcess}
              className="cl-post-options-button tw-items-center cl-text-caption tw-flex tw-gap-[2px] tw-cursor-pointer tw-p-[7px] tw-font-Inter tw-border-none tw-rounded-sm tw-bg-transparent tw-whitespace-nowrap"
            >
              <TbTagOff
                size={16}
                style={{ marginLeft: "-2px", marginRight: "3px" }}
              />
              <span>Remove tag</span>
            </button>
          )}
          {isOwnPost && tagging.length > 0 && (
            <button
              onClick={() => {
                setisOptionsToggled(false);
                setisEditTagsOpen(true);
              }}
              className="cl-post-options-button tw-items-center cl-text-caption tw-flex tw-gap-[2px] tw-cursor-pointer tw-p-[7px] tw-font-Inter tw-border-none tw-rounded-sm tw-bg-transparent tw-whitespace-nowrap"
            >
              <FaUserTag size={14} style={{ marginRight: "4px" }} />
              <span>Edit tags</span>
            </button>
          )}
          {(isOwnPost || canArchiveCommunity) &&
            (post.is_archived ? (
              <button
                onClick={() => {
                  ArchivePostProcess(false);
                }}
                className="cl-post-options-button tw-items-center cl-text-caption tw-flex tw-gap-[2px] tw-cursor-pointer tw-p-[7px] tw-font-Inter tw-border-none tw-rounded-sm tw-bg-transparent"
              >
                <RiInboxUnarchiveFill
                  size={16}
                  style={{ marginLeft: "-2px", marginRight: "2px" }}
                />
                <span>Unarchive</span>
              </button>
            ) : (
              <button
                onClick={() => {
                  ArchivePostProcess(true);
                }}
                className="cl-post-options-button tw-items-center cl-text-caption tw-flex tw-gap-[2px] tw-cursor-pointer tw-p-[7px] tw-font-Inter tw-border-none tw-rounded-sm tw-bg-transparent"
              >
                <FaArchive size={12} style={{ marginRight: "4px" }} />
                <span>Archive</span>
              </button>
            ))}
          {isOwnPost && (
            <button
              onClick={DeletePostProcess}
              className="cl-post-options-button cl-post-options-button--danger tw-items-center cl-text-caption tw-flex tw-gap-[2px] tw-cursor-pointer tw-p-[7px] tw-font-Inter tw-border-none tw-rounded-sm tw-bg-transparent"
            >
              <MdDelete size={18} style={{ marginLeft: "-3px" }} />
              <span>Delete</span>
            </button>
          )}
          {canTakeDown && <button type="button" className="cl-post-options-button cl-post-options-button--danger tw-items-center cl-text-caption tw-flex tw-gap-[6px] tw-cursor-pointer tw-p-[7px] tw-border-none tw-rounded-sm tw-bg-transparent"
            onClick={() => { setisOptionsToggled(false); setReason(''); setTakedown({ realmId: post.community!.realm_id, postId: post.post_id,
              version: post.updated_at || post.date_posted, token }); }}><MdReport size={15}/><span>Take down post</span></button>}
          {!isOwnPost && (
            <button
              onClick={() => {
                setisOptionsToggled(false);
                setisReportOpen(true);
              }}
              className="cl-post-options-button cl-post-options-button--danger tw-items-center cl-text-caption tw-flex tw-gap-[2px] tw-cursor-pointer tw-p-[7px] tw-font-Inter tw-border-none tw-rounded-sm tw-bg-transparent"
            >
              <MdReport
                size={15}
                style={{ marginLeft: "-1px", marginRight: "4px" }}
              />
              <span>Report</span>
            </button>
          )}
        </div>, portalRoot
      )}
      <button
        type="button"
        aria-label="Post options"
        aria-expanded={isOptionsToggled}
        onClick={() => {
          setCommunityActions(null);
          const rect = wrapperRef.current?.getBoundingClientRect();
          if (rect) {
            setMenuPosition({
              top: Math.min(rect.bottom + 6, Math.max(12, window.innerHeight - 360)),
              right: Math.max(12, window.innerWidth - rect.right),
            });
          }
          setisOptionsToggled(!isOptionsToggled);
        }}
        className={post.content_type === "scene" ? "cl-scene-kebab" : "tw-w-[25px] tw-h-[20px] tw-border-none tw-bg-transparent tw-cursor-pointer"}
      >
        <BsThreeDots style={{ fontSize: post.content_type === "scene" ? "24px" : "17px", color: post.content_type === "scene" ? "currentColor" : "var(--text)" }} />
      </button>
      {isReportOpen && (
        <ReportModal
          targetType="post"
          targetId={post.post_id}
          onClose={() => setisReportOpen(false)}
        />
      )}
      {takedown && <ReviewReasonModal title="Take down post" confirmLabel="Confirm takedown" reason={reason} busy={reviewBusy}
        onReasonChange={setReason} onConfirm={() => void submitTakedown()} onClose={() => { if (!reviewBusy) setTakedown(null); }} />}
      {editing && isOwnPost && <EditPost key={`${post.post_id}:${token}`} post={post} onClose={() => setEditing(false)}/>}
      {changingAudience && isOwnPost && <ChangePostAudience key={`${post.post_id}:${token}`} post={post} onClose={() => setChangingAudience(false)}/>}
      {isEditTagsOpen && (
        <EditTagsModal
          postId={post.post_id}
          destinationEntityId={post.community?.entity_id}
          tagging={tagging}
          onChange={(remaining) => onTaggingChange?.(remaining)}
          onClose={() => setisEditTagsOpen(false)}
        />
      )}
    </div>
  );
}

export default PostOptions;
