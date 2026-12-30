import { ProfileEventsWidget } from "@/app/calendar/ProfileEvents";
import { canManageRealm } from "@/app/tabs/realms/manage/manageTabs";
/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable @typescript-eslint/no-explicit-any */
// import CachedImage from "@/app/reusables/cachers/CachedImage";
import {
  ProfileUserInfoInterface,
  AuthenticationInterface,
  IPost,
  IRealmProfileInfo,
} from "@/reusables/vars/interfaces";
// import { IoArrowBack } from "react-icons/io5";
import { useNavigate, useParams } from "react-router-dom";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import ProfileCoverContainer from "./ProfileCoverContainer";
import ProfilePicContainer from "./ProfilePicContainer";
import { motion } from "framer-motion";
import { PaginationProp } from "@/reusables/vars/props";
import { postsliststate } from "@/redux/actions/states";
import PostItem from "./PostItem";
import SavesContainer from "./SavesContainer";
import ArchivesContainer from "./ArchivesContainer";
import SubmissionsContainer from "./SubmissionsContainer";
import PostItemLoader from "@/app/reusables/loaders/PostItemLoader";
import { FaFileAlt } from "react-icons/fa";
import { AiOutlineLoading3Quarters } from "react-icons/ai";
import { RiVerifiedBadgeFill } from "react-icons/ri";
import { NewPostModal } from "@/app/widgets/modals/CreatePost/NewPostModal";
import { CommunityDestinationAllowed } from "@/app/reusables/CommunityPostScope";
import { useDispatch, useSelector } from "react-redux";
import { Avatar, Btn, Card, Icon, PageFlag } from "@/reusables/design";
import {
  AcceptContactRequest,
  BlockUserRequest,
  ContactRequest,
  CreateInitialConversation,
  DeclineContactRequest,
  FollowRealmRequest,
  GetPostRequest,
  UnfollowRealmRequest,
} from "@/reusables/hooks/requests";
import { MdBlock, MdPerson, MdReport } from "react-icons/md";
import { IoClose } from "react-icons/io5";
import { BsThreeDots } from "react-icons/bs";
import ReportModal from "@/app/widgets/modals/ReportModal";
import ConfirmModal from "@/app/widgets/modals/ConfirmModal";
import {
  ConfirmPrompt,
  removeConnectionPrompt,
  unfollowPrompt,
} from "@/app/widgets/modals/confirmPrompts";
import { PiShareFat } from "react-icons/pi";
import { SET_MINIMIZED_CONVERSATION } from "@/redux/types";
import { notifyRequestError } from "@/reusables/hooks/errormessages";

type RealmFeedMode = "posts" | "saves" | "archives" | "submissions";
const REALM_FEED_TABS: { key: RealmFeedMode; label: string }[] = [
  { key: "posts", label: "Posts" },
  { key: "saves", label: "Saves" },
  { key: "archives", label: "Archives" },
  { key: "submissions", label: "Submissions" },
];

function RealmProfile({
  realmInfo,
  GetProfileInfoProcess,
  isSharePage = false,
}: {
  realmInfo: IRealmProfileInfo;
  GetProfileInfoProcess: (callback: () => void) => void;
  isSharePage?: boolean;
}) {
  const authentication: AuthenticationInterface = useSelector(
    (state: any) => state.authentication,
  );

  const screensizelistener = useSelector(
    (state: any) => state.screensizelistener,
  );

  const navigate = useNavigate();
  const dispatch = useDispatch();
  const alerts = useSelector((state: any) => state.alerts);

  const divlazyloaderRef = useRef<HTMLDivElement | null>(null);
  const divcontentRef = useRef<HTMLDivElement | null>(null);

  const [paginatedPosts, setpaginatedPosts] =
    useState<PaginationProp<IPost>>(postsliststate);
  const posts: IPost[] = paginatedPosts.results;
  const [ispostsloaded, setispostsloaded] = useState<boolean>(false); // must be false when actual
  const [loadError, setLoadError] = useState(false);
  const [createposttext, setcreateposttext] = useState<string>("");
  const [toggleNewPostModal, settoggleNewPostModal] = useState<any>({
    toggle: false,
    withImage: false,
  });

  const [isConnectionButtonsLoading, setisConnectionButtonsLoading] =
    useState<boolean>(false);

  const [isOptionsToggled, setisOptionsToggled] = useState<boolean>(false);
  const [isReportOpen, setisReportOpen] = useState<boolean>(false);
  const [isBlockLoading, setisBlockLoading] = useState<boolean>(false);
  const [confirmBlock, setconfirmBlock] = useState<boolean>(false);
  // One prompt guards every destructive button on this page - it carries
  // the action to run, so the modal itself stays stateless.
  const [confirmAction, setconfirmAction] = useState<{
    prompt: ConfirmPrompt;
    run: () => void;
  } | null>(null);
  const optionsWrapperRef = useRef<HTMLDivElement>(null);

  const [page, setpage] = useState<number>(1);
  const [range] = useState<number>(20);

  const params = useParams();
  const realmAvatarSrc: string | undefined =
    realmInfo.profile != null && realmInfo.profile !== "none"
      ? realmInfo.profile
      : undefined;
  // Whether the currently *acting* entity (which may be a different page
  // than the personal account, or the page itself) is this exact page -
  // not just "do I administer it". A page can't follow or message itself.
  const isSelf = authentication.active_entity_context.id === realmInfo.entity;

  // Which list the feed column shows - only the page's own acting admin gets
  // the choice. "?feed=archives" (a Moment's Archive link) opens on Archives.
  const [feedmode, setfeedmode] = useState<RealmFeedMode>(() => {
    const feed = new URLSearchParams(window.location.search).get("feed");
    return feed === "archives" || feed === "saves" || feed === "submissions" ? feed : "posts";
  });
  const isMobileView = screensizelistener.W < 800;
  // The containers only use it to know when to refetch; one per page.
  const feedProfileInfo = useMemo(
    () => ({ id: realmInfo.entity }) as unknown as ProfileUserInfoInterface,
    [realmInfo.entity],
  );

  // A "page" is the standalone, followable realm type; servers/groups/channels
  // are membership spaces you leave rather than block. Both are reportable -
  // only pages get a block button, because blocking a space you're a member of
  // would leave the membership behind and mean something different.
  const isPage = realmInfo.type === "page";
  const realmNoun = isPage ? "page" : realmInfo.type || "realm";

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        optionsWrapperRef.current &&
        !optionsWrapperRef.current.contains(event.target as Node)
      ) {
        setisOptionsToggled(false);
        setconfirmBlock(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Two-step, same as the user profile: the first click arms, the second
  // commits. Blocking a page tears down follows and connections server-side,
  // so a stray click on a dropdown item must not be enough to trigger it.
  const blockRealmProcess = () => {
    if (!confirmBlock) {
      setconfirmBlock(true);
      return;
    }
    setisBlockLoading(true);
    BlockUserRequest(
      realmInfo.entity,
      dispatch,
      alerts,
      setisBlockLoading,
    ).then((success) => {
      if (success) {
        navigate("/");
      } else {
        setconfirmBlock(false);
      }
    });
  };

  // Same live-refresh as the user profile: a page's admins can accept a
  // contact request, and the requester may be sitting on the page looking at
  // a stale "Pending" button. Pages are never private, so only the button
  // state is at stake here - not access.
  useEffect(() => {
    if (!realmInfo?.entity) return;

    // Debounced for the same reason as the user profile: one change emits
    // several relay events, and each would trigger its own refetch.
    let timer: ReturnType<typeof setTimeout> | null = null;

    const onRelay = (e: Event) => {
      const detail = (e as CustomEvent).detail || {};
      // Only when the change is with THIS page - see Profile.tsx.
      if (!detail.entityID || detail.entityID !== realmInfo.entity) return;

      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        GetProfileInfoProcess(() => {});
      }, 300);
    };

    document.addEventListener("profile-events-relay", onRelay);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("profile-events-relay", onRelay);
    };
  }, [realmInfo?.entity]);

  useEffect(() => {
    let currentView = false;
    if (divcontentRef) {
      if (divcontentRef.current) {
        divcontentRef.current.onscroll = () => {
          // console.log("Hello")
          if (divlazyloaderRef && divlazyloaderRef.current) {
            const top = divlazyloaderRef.current.getBoundingClientRect().top;
            const isVisible = top + 0 >= 0 && top - 0 <= window.innerHeight;
            // const isVisible = top > 0 ? true : false;
            // console.log((top + 0) >= 0 && (top - 0) <= window.innerHeight);
            if (currentView != isVisible) {
              currentView = isVisible;
              if (currentView) {
                // setrange((prev) => prev + 20);
                setpage((prev) => prev + 1);
              }
            }
          }
        };
      }
    }
  }, [divcontentRef, divlazyloaderRef, realmInfo]);

  const GetPostProcess = () => {
    setLoadError(false);
    GetPostRequest({
      current_user_id: authentication.user.entity_id,
      userID: params.userID,
      page: page,
      range: range,
    })
      .then((response) => {
        setpaginatedPosts((prev) => {
          const combinedList = [...prev.results, ...response.results];
          const uniqueById = combinedList
            .filter(
              (obj, index, self) =>
                index === self.findIndex((t) => t.post_id === obj.post_id),
            )
            .sort(
              (a: any, b: any) =>
                new Date(b.date_posted).getTime() -
                new Date(a.date_posted).getTime(),
            );

          return {
            ...response,
            results: uniqueById,
          };
        });
        setispostsloaded(true);
      })
      .catch((err: any) => {
        setLoadError(true);
        setispostsloaded(true);
        notifyRequestError(err, "Posts could not be loaded.");
      });
  };

  // A Connection is entity<->entity, so a page can be added as a contact the
  // same way a person can. The endpoint resolves the target generically, so
  // entity_id is the canonical target the backend keys on.
  const AddRealmContactProcess = () => {
    setisConnectionButtonsLoading(true);
    ContactRequest(
      { entity_id: realmInfo.entity },
      dispatch,
      alerts,
      (loading: boolean) => {
        setisConnectionButtonsLoading(loading);
        if (!loading) GetProfileInfoProcess(() => {});
      },
    );
  };

  // Acting on an existing connection with this page: cancel my own outgoing
  // request, or accept/decline one the page sent me. Mirrors the user
  // profile's initiateConnectionProcess ("cancel" maps to action "remove").
  const realmConnectionProcess = (
    mode: "cancel" | "accept" | "decline" | "remove",
  ) => {
    const connection_id = realmInfo.connection?.connection_id;
    if (!connection_id) return;

    setisConnectionButtonsLoading(true);
    const done = () => {
      GetProfileInfoProcess(() => setisConnectionButtonsLoading(false));
    };

    // entity_id only routes the SSE notification - the backend derives the
    // real participants from the connection rows themselves. The entity id is
    // the correct channel key for a page.
    const payload = { connection_id, entity_id: realmInfo.entity };

    if (mode === "accept") {
      AcceptContactRequest(payload, dispatch, alerts, done);
    } else {
      DeclineContactRequest(
        { ...payload, action: mode === "cancel" ? "remove" : "decline" },
        dispatch,
        alerts,
        done,
      );
    }
  };

  const FollowRealmProcess = () => {
    setisConnectionButtonsLoading(true);
    FollowRealmRequest({ entity_id: realmInfo.entity })
      .then((response) => {
        GetProfileInfoProcess(() => {
          setisConnectionButtonsLoading(false);
        });
        console.log(response);
      })
      .catch((err) => {
        setisConnectionButtonsLoading(false);
        console.log(err);
        notifyRequestError(err, "We couldn't follow this page.");
      });
  };

  const UnfollowRealmProcess = () => {
    setisConnectionButtonsLoading(true);
    UnfollowRealmRequest({ entity_id: realmInfo.entity })
      .then((response) => {
        GetProfileInfoProcess(() => {
          setisConnectionButtonsLoading(false);
        });
        console.log(response);
      })
      .catch((err) => {
        setisConnectionButtonsLoading(false);
        console.log(err);
        notifyRequestError(err, "We couldn't unfollow this page.");
      });
  };

  // Unfollowing and unfriending are silent and one-tap, so both confirm
  // first - the same guard the app puts in front of them. A page is never
  // private, so an unfollow here is never a pending request being withdrawn.
  const requestUnfollowRealm = () =>
    setconfirmAction({
      prompt: unfollowPrompt(realmInfo.name, true, false, realmNoun),
      run: UnfollowRealmProcess,
    });

  const requestRemoveRealmConnection = () =>
    setconfirmAction({
      prompt: removeConnectionPrompt(realmInfo.name, true),
      run: () => realmConnectionProcess("remove"),
    });

  useEffect(() => {
    GetPostProcess();
  }, [params.userID, page, realmInfo]);

  const navigateToConversation = (conversationID: any) => {
    if (screensizelistener.W <= 1100) {
      navigate(`/messages/${conversationID}`);
    } else {
      dispatch({
        type: SET_MINIMIZED_CONVERSATION,
        payload: {
          conversation: {
            conversationID: conversationID,
          },
        },
      });
    }
  };

  const CreateConversationProcess = () => {
    CreateInitialConversation(realmInfo.entity)
      .then((response) => {
        if (response) {
          navigateToConversation(response);
        }
      })
      .catch((err) => {
        console.log(err);
      });
  };

  return (
    <CommunityDestinationAllowed.Provider value={isSelf}>
      <div
        ref={divcontentRef}
        className="cl-profile-page__shell tw-w-full tw-h-full tw-absolute tw-flex tw-flex-col tw-items-center tw-z-[2] tw-gap-[6px] tw-overflow-y-scroll x-scroll"
        data-share-page={isSharePage ? "true" : "false"}
      >
        {isSharePage && (
          <div className="cl-shared-profile-badge">
            <PiShareFat />
            <span>Shared page</span>
          </div>
        )}
        <div className="cl-profile-page__hero tw-mb-[6px] tw-w-full tw-h-auto tw-min-h-[auto] sm:tw-min-h-[500px] tw-flex tw-flex-col tw-justify-start sm:tw-justify-center tw-items-center tw-py-[0px] sm:tw-py-[0px]">
          <ProfileCoverContainer
            userID={realmInfo.id}
            realm_id={realmInfo.realm_id}
            realm_type={realmInfo.type}
            coverphoto={realmInfo.cover_photo}
            type="realm"
            isAllowed={realmInfo.is_admin}
            getpostprocess={() => {}}
          />
          <div className="cl-profile-picrow tw-w-[calc(100%-24px)] sm:tw-w-[calc(100%-80px)] tw-h-auto sm:tw-h-[150px] tw-bg-transparent tw-max-w-[calc(1200px-80px)] tw-flex tw-flex-col sm:tw-flex-row tw-items-center tw-justify-center tw-flex-wrap tw-pl-[12px] tw-pr-[12px] sm:tw-pl-[40px] sm:tw-pr-[40px]">
            <ProfilePicContainer
              userID={realmInfo.id}
              entityId={realmInfo.entity}
              realm_id={realmInfo.realm_id}
              realm_type={realmInfo.type}
              profile={realmInfo.profile}
              name={realmInfo.name}
              type="realm"
              isAllowed={realmInfo.is_admin}
              getpostprocess={() => {}}
            />
            <div className="cl-profile-identity tw-bg-transparent tw-flex tw-flex-col sm:tw-flex-row tw-flex-1 tw-h-auto sm:tw-h-full tw-items-center">
              <div className="cl-profile-identity__meta tw-flex tw-flex-1 tw-flex-col tw-items-center sm:tw-items-start tw-justify-center tw-h-full tw-p-[16px] tw-sm:p-[0px]">
                <span className="cl-identity-name cl-text-hero tw-font-bold tw-flex tw-items-center tw-gap-[5px]">
                  <span>{realmInfo.name}</span>
                  {realmInfo.is_verified && (
                    <RiVerifiedBadgeFill size={18} color="var(--brand)" />
                  )}
                  <span className="tw-pt-[2px] tw-pl-[2px] tw-absolute">
                    <PageFlag is={realmInfo.type === "page"} size={18} />
                  </span>
                </span>
                <span className="cl-text-body tw-break-all tw-mb-[14px]">
                  {realmInfo.email}
                </span>
                <span className="cl-text-body tw-break-all">
                  @{realmInfo.slug}
                </span>
              </div>
              <div className="cl-profile-actions">
                {!authentication.auth && (
                  <div className="tw-flex tw-flex-wrap tw-flex-col sm:tw-flex-row tw-items-center sm:tw-w-auto tw-w-full sm:tw-pb-[0px] tw-pb-[20px] tw-gap-[10px]">
                    <span className="cl-text-body tw-font-semibold tw-font-Inter">
                      You are not logged in
                    </span>
                    <button
                      onClick={() => {
                        navigate("/login");
                      }}
                      className="cl-profile-action-button tw-min-w-[100px] tw-cursor-pointer tw-font-semibold tw-font-Inter tw-p-[8px] tw-pl-[10px] tw-pr-[10px] tw-rounded-[12px] cl-text-caption"
                    >
                      Login
                    </button>
                  </div>
                )}
                {authentication.auth && (
                  <div className="tw-flex sm:tw-w-auto tw-w-full sm:tw-pb-[0px] tw-pb-[20px] tw-gap-[4px] tw-justify-center">
                    {canManageRealm(realmInfo) && (
                      <button
                        onClick={() => {
                          navigate(`/realms/${realmInfo.realm_id}`);
                        }}
                        className="cl-profile-action-button--secondary tw-min-w-[80px] tw-cursor-pointer tw-font-semibold tw-font-Inter tw-p-[8px] tw-pl-[10px] tw-pr-[10px] tw-rounded-[12px] cl-text-caption"
                      >
                        Manage
                      </button>
                    )}
                    {!isSelf &&
                      (realmInfo.is_follower ? (
                        <button
                          onClick={requestUnfollowRealm}
                          disabled={isConnectionButtonsLoading}
                          className="cl-profile-action-button--secondary tw-cursor-pointer tw-font-semibold tw-font-Inter tw-p-[8px] tw-pl-[10px] tw-pr-[10px] tw-rounded-[12px] cl-text-caption"
                        >
                          {isConnectionButtonsLoading ? (
                            <motion.div
                              animate={{
                                rotate: -360,
                              }}
                              transition={{
                                duration: 1,
                                repeat: Infinity,
                              }}
                              id="div_loader_request_nano_light"
                            >
                              <AiOutlineLoading3Quarters
                                style={{
                                  fontSize: "15px",
                                  color: "var(--brand)",
                                }}
                              />
                            </motion.div>
                          ) : (
                            <div className="tw-min-w-[80px]">Unfollow</div>
                          )}
                        </button>
                      ) : (
                        <button
                          onClick={FollowRealmProcess}
                          disabled={isConnectionButtonsLoading}
                          className="cl-profile-action-button tw-cursor-pointer tw-font-semibold tw-font-Inter tw-p-[8px] tw-pl-[10px] tw-pr-[10px] tw-rounded-[12px] cl-text-caption"
                        >
                          {isConnectionButtonsLoading ? (
                            <motion.div
                              animate={{
                                rotate: -360,
                              }}
                              transition={{
                                duration: 1,
                                repeat: Infinity,
                              }}
                              id="div_loader_request_nano_light"
                            >
                              <AiOutlineLoading3Quarters
                                style={{ fontSize: "15px" }}
                              />
                            </motion.div>
                          ) : (
                            <div className="tw-min-w-[80px]">Follow</div>
                          )}
                        </button>
                      ))}
                  </div>
                )}
                {authentication.auth && !isSelf && (
                  <div className="tw-flex tw-gap-[5px] tw-pl-[5px] tw-flex-wrap tw-justify-center tw-items-center">
                    {/* can_connect is only sent by bots, and only as false. A bot
                      has nothing to accept a request WITH, so the button would
                      exist purely to be refused - `!== false` keeps realms, which
                      never send the field, exactly as they were. */}
                    {realmInfo.can_connect === false ? null : !realmInfo
                        .connection?.is_connection_present ? (
                      <button
                        onClick={AddRealmContactProcess}
                        disabled={isConnectionButtonsLoading}
                        className="cl-profile-action-button tw-cursor-pointer tw-font-semibold tw-font-Inter tw-p-[8px] tw-pl-[10px] tw-pr-[10px] tw-rounded-[12px] cl-text-caption"
                      >
                        {isConnectionButtonsLoading ? (
                          <motion.div
                            animate={{
                              rotate: -360,
                            }}
                            transition={{
                              duration: 1,
                              repeat: Infinity,
                            }}
                            id="div_loader_request_nano_light"
                          >
                            <AiOutlineLoading3Quarters
                              style={{ fontSize: "15px" }}
                            />
                          </motion.div>
                        ) : (
                          <div className="tw-min-w-[80px]">Add Contact</div>
                        )}
                      </button>
                    ) : realmInfo.connection?.is_connection_handshaked ? (
                      <button
                        onClick={requestRemoveRealmConnection}
                        className="cl-profile-action-button--secondary tw-cursor-pointer tw-font-semibold tw-font-Inter tw-p-[8px] tw-pl-[10px] tw-pr-[10px] tw-rounded-[12px] cl-text-caption"
                      >
                        {isConnectionButtonsLoading ? (
                          <motion.div
                            animate={{
                              rotate: -360,
                            }}
                            transition={{
                              duration: 1,
                              repeat: Infinity,
                            }}
                            id="div_loader_request_nano_light"
                          >
                            <AiOutlineLoading3Quarters
                              style={{ fontSize: "15px" }}
                            />
                          </motion.div>
                        ) : (
                          "Connected"
                        )}
                      </button>
                    ) : realmInfo.connection?.is_user_connection_initiator ? (
                      // My own outgoing request - withdrawable, not just a status.
                      <button
                        onClick={() => realmConnectionProcess("cancel")}
                        disabled={isConnectionButtonsLoading}
                        className="cl-profile-action-button--secondary tw-cursor-pointer tw-font-semibold tw-font-Inter tw-p-[8px] tw-pl-[10px] tw-pr-[10px] tw-rounded-[12px] cl-text-caption"
                      >
                        {isConnectionButtonsLoading ? (
                          <motion.div
                            animate={{ rotate: -360 }}
                            transition={{ duration: 1, repeat: Infinity }}
                            id="div_loader_request_nano_light"
                          >
                            <AiOutlineLoading3Quarters
                              style={{
                                fontSize: "15px",
                                color: "var(--brand)",
                              }}
                            />
                          </motion.div>
                        ) : (
                          <div className="tw-min-w-[80px]">Cancel Request</div>
                        )}
                      </button>
                    ) : (
                      // The page requested me - same accept/decline pair the user
                      // profile offers.
                      <Fragment>
                        <button
                          onClick={() => realmConnectionProcess("accept")}
                          disabled={isConnectionButtonsLoading}
                          className="cl-profile-action-button tw-cursor-pointer tw-font-semibold tw-font-Inter tw-p-[8px] tw-pl-[10px] tw-pr-[10px] tw-rounded-[12px] cl-text-caption"
                        >
                          {isConnectionButtonsLoading ? (
                            <motion.div
                              animate={{
                                rotate: -360,
                              }}
                              transition={{
                                duration: 1,
                                repeat: Infinity,
                              }}
                              id="div_loader_request_nano_light"
                            >
                              <AiOutlineLoading3Quarters
                                style={{ fontSize: "15px" }}
                              />
                            </motion.div>
                          ) : (
                            <div className="tw-min-w-[80px]">Accept</div>
                          )}
                        </button>
                        <button
                          onClick={() => realmConnectionProcess("decline")}
                          disabled={isConnectionButtonsLoading}
                          className="cl-profile-action-button--secondary tw-cursor-pointer tw-font-semibold tw-font-Inter tw-p-[8px] tw-pl-[10px] tw-pr-[10px] tw-rounded-[12px] cl-text-caption"
                        >
                          {isConnectionButtonsLoading ? (
                            <motion.div
                              animate={{
                                rotate: -360,
                              }}
                              transition={{
                                duration: 1,
                                repeat: Infinity,
                              }}
                              id="div_loader_request_nano_light"
                            >
                              <AiOutlineLoading3Quarters
                                style={{ fontSize: "15px" }}
                              />
                            </motion.div>
                          ) : (
                            <div className="tw-min-w-[80px]">Decline</div>
                          )}
                        </button>
                      </Fragment>
                    )}
                    <button
                      onClick={() => {
                        CreateConversationProcess();
                      }}
                      className="cl-profile-action-button tw-min-w-[100px] tw-cursor-pointer tw-font-semibold tw-font-Inter tw-p-[8px] tw-pl-[10px] tw-pr-[10px] tw-rounded-[12px] cl-text-caption"
                    >
                      Message
                    </button>
                    {!isSelf && (
                      <div
                        ref={optionsWrapperRef}
                        className="cl-profile-actions__menu tw-relative tw-flex tw-items-center"
                      >
                        <button
                          onClick={() => {
                            setisOptionsToggled((prev) => !prev);
                          }}
                          className="tw-ml-[0px] sm:tw-ml-[10px] tw-w-[32px] tw-h-[32px] tw-flex tw-items-center tw-justify-center tw-rounded-full tw-border-none tw-bg-transparent hover:tw-bg-[var(--surface-hover)] tw-cursor-pointer"
                          aria-label="More options"
                        >
                          <BsThreeDots
                            style={{ fontSize: "17px", color: "var(--text)" }}
                          />
                        </button>
                        {isOptionsToggled && (
                          <div className="cl-post-options-menu tw-z-[2] tw-flex tw-flex-col tw-gap-[2px] tw-min-w-[160px] tw-absolute tw-right-[0px] tw-top-[36px] tw-p-[10px] tw-rounded-md tw-border-solid tw-border-[1px] tw-shadow-md">
                            {isPage && (
                              <Fragment>
                                <button
                                  disabled={isBlockLoading}
                                  onClick={() => {
                                    blockRealmProcess();
                                  }}
                                  className="cl-post-options-button cl-post-options-button--danger tw-items-center cl-text-caption tw-flex tw-gap-[2px] tw-cursor-pointer tw-p-[7px] tw-font-Inter tw-border-none tw-rounded-sm tw-bg-transparent"
                                >
                                  <MdBlock
                                    size={15}
                                    style={{
                                      marginLeft: "-1px",
                                      marginRight: "4px",
                                    }}
                                  />
                                  <span>
                                    {isBlockLoading
                                      ? "Blocking…"
                                      : confirmBlock
                                        ? "Confirm block"
                                        : "Block"}
                                  </span>
                                </button>
                                {confirmBlock && !isBlockLoading && (
                                  <button
                                    onClick={() => setconfirmBlock(false)}
                                    className="cl-post-options-button tw-items-center cl-text-caption tw-flex tw-gap-[2px] tw-cursor-pointer tw-p-[7px] tw-font-Inter tw-border-none tw-rounded-sm tw-bg-transparent"
                                  >
                                    <IoClose
                                      size={15}
                                      style={{
                                        marginLeft: "-1px",
                                        marginRight: "4px",
                                      }}
                                    />
                                    <span>Cancel block</span>
                                  </button>
                                )}
                              </Fragment>
                            )}
                            <button
                              onClick={() => {
                                setisOptionsToggled(false);
                                setisReportOpen(true);
                              }}
                              className="cl-post-options-button cl-post-options-button--danger tw-items-center cl-text-caption tw-flex tw-gap-[2px] tw-cursor-pointer tw-p-[7px] tw-font-Inter tw-border-none tw-rounded-sm tw-bg-transparent"
                            >
                              <MdReport
                                size={15}
                                style={{
                                  marginLeft: "-1px",
                                  marginRight: "4px",
                                }}
                              />
                              <span>Report</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        {isReportOpen && (
          <ReportModal
            targetType="realm"
            targetId={realmInfo.entity}
            title={`Report this ${realmNoun}`}
            onClose={() => setisReportOpen(false)}
          />
        )}
        {confirmAction && (
          <ConfirmModal
            {...confirmAction.prompt}
            onClose={() => setconfirmAction(null)}
            onConfirm={() => {
              const { run } = confirmAction;
              setconfirmAction(null);
              run();
            }}
          />
        )}
        <div className="cl-profile-page__content cl-bleed-host tw-bg-transparent tw-max-w-[1200px] tw-w-[calc(100%-24px)] sm:tw-w-[98%] tw-flex tw-flex-col md:tw-flex-row tw-gap-[6px] tw-items-stretch md:tw-items-start">
          <div className="cl-profile-page__sidebar tw-bg-transparent tw-w-full tw-flex tw-flex-col tw-gap-[8px] tw-items-center md:tw-sticky tw-top-[10px] tw-max-w-[100%] md:tw-max-w-[400px]">
            <div className="cl-profile-surface tw-w-full tw-h-fit tw-flex tw-flex-col">
              <div
                className={`tw-w-[calc(100%-40px)] tw-p-[18px] tw-flex tw-flex-col ${realmInfo.description && realmInfo.description.length >= 600 ? "tw-items-start" : "tw-items-center"} tw-gap-[12px]`}
              >
                <span className="cl-text-body">{realmInfo.description}</span>
              </div>
              <hr className="tw-w-[calc(100%-40px)] tw-border-[var(--border)] tw-opacity-[0.7] tw-mb-[0px] tw-z-[0]" />
              <div className="tw-w-full tw-p-[18px] tw-flex tw-flex-col tw-items-start tw-gap-[12px]">
                <span className="cl-text-body tw-flex tw-items-center">
                  <MdPerson
                    size={22}
                    color="var(--text-2)"
                    style={{ marginRight: "5px" }}
                  />
                  {realmInfo.followers_count > 0 ? (
                    <Fragment>
                      Followed by&nbsp;
                      <span className="tw-font-semibold">
                        {realmInfo.followers_count} people
                      </span>
                    </Fragment>
                  ) : (
                    "No followers yet"
                  )}
                </span>
              </div>
            </div>
            {isPage && <ProfileEventsWidget entityId={realmInfo.entity} />}
          </div>
          <div className="cl-profile-page__feed tw-w-full tw-pb-[16px] tw-flex tw-flex-col tw-items-center tw-gap-[0px]">
            {/* Posts / Saves / Archives - the user profile's bar, for the page
              you are acting as (saved and archived lists are the ACTING
              entity's own, so the server returns this page's). */}
            {isSelf && (
              <div className="cl-profile-surface cl-profile-page__feed-nav tw-w-full tw-h-fit tw-flex tw-mb-[6px]">
                <div
                  className="tw-w-full tw-p-[10px] tw-flex tw-flex-row tw-flex-wrap tw-items-center tw-gap-[4px]"
                  style={{
                    justifyContent: isMobileView ? "center" : "flex-start",
                  }}
                >
                  {REALM_FEED_TABS.map((t) => (
                    <button
                      key={t.key}
                      data-active={feedmode === t.key}
                      onClick={() => setfeedmode(t.key)}
                      style={{
                        backgroundColor:
                          feedmode === t.key
                            ? "var(--brand-soft)"
                            : "transparent",
                        color:
                          feedmode === t.key ? "var(--brand)" : "var(--text-2)",
                      }}
                      className="cl-profile-tab-button tw-flex tw-flex-row tw-gap-[5px] tw-items-center tw-font-Inter tw-p-[6px] tw-px-[10px] tw-cursor-pointer tw-rounded-md tw-border-none"
                    >
                      <span className="cl-text-caption tw-font-semibold">
                        {t.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {feedmode === "saves" && isSelf && (
              <SavesContainer profileInfo={feedProfileInfo} />
            )}
            {feedmode === "submissions" && isSelf && <SubmissionsContainer ownerEntityId={realmInfo.entity} />}
            {feedmode === "archives" && isSelf && (
              <ArchivesContainer profileInfo={feedProfileInfo} />
            )}
            {(feedmode === "posts" || !isSelf) && (
              <Fragment>
                {toggleNewPostModal.toggle && realmInfo.is_admin && (
                  <NewPostModal
                    toShare={false}
                    sharePreviewData={null}
                    withImage={toggleNewPostModal.withImage}
                    profileInfo={{
                      id: authentication.user.userID,
                      entityID: authentication.user.entity_id,
                      username: authentication.user.username,
                    }}
                    otherEntityID={authentication.user.entity_id}
                    setcreateposttext={setcreateposttext}
                    getpostprocess={GetPostProcess}
                    onclose={settoggleNewPostModal}
                  />
                )}
                {canManageRealm(realmInfo) && (
                  <Fragment>
                    <Card
                      pad={14}
                      className="cl-bleed"
                      style={{ marginBottom: 0, width: "100%" }}
                    >
                      {toggleNewPostModal.toggle && (
                        <NewPostModal
                          toShare={false}
                          sharePreviewData={null}
                          withImage={toggleNewPostModal.withImage}
                          profileInfo={{
                            id: authentication.user.userID,
                            entityID: authentication.user.entity_id,
                            username: authentication.user.username,
                          }}
                          otherEntityID={authentication.user.entity_id}
                          setcreateposttext={setcreateposttext}
                          getpostprocess={GetPostProcess}
                          onclose={settoggleNewPostModal}
                        />
                      )}
                      <div
                        style={{
                          display: "flex",
                          gap: 10,
                          alignItems: "center",
                        }}
                      >
                        <Avatar
                          id={realmInfo.slug ?? undefined}
                          entityId={realmInfo.entity}
                          name={realmInfo.name ?? ""}
                          src={realmAvatarSrc}
                          size={42}
                        />
                        <input
                          type="text"
                          autoComplete="off"
                          value={createposttext}
                          onFocus={() => {
                            settoggleNewPostModal({
                              toggle: true,
                              withImage: false,
                            });
                          }}
                          onChange={(e) => {
                            setcreateposttext(e.target.value);
                          }}
                          onKeyDown={(e) => {
                            if (createposttext.trim() !== "") {
                              if (e.key == "Enter") {
                                // CreatePostProcess()
                              }
                            }
                          }}
                          className="tw-font-Inter"
                          placeholder="Publish a post"
                          style={{
                            flex: 1,
                            height: 42,
                            border: "none",
                            outline: "none",
                            background: "var(--input)",
                            padding: "0 16px",
                            borderRadius: 21,
                            color: "var(--text)",
                            fontSize: "var(--fs-body)",
                          }}
                        />
                      </div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 4,
                          marginTop: 10,
                          paddingTop: 10,
                          borderTop: "1px solid var(--border)",
                        }}
                      >
                        <button
                          onClick={() => {
                            settoggleNewPostModal({
                              toggle: true,
                              withImage: true,
                            });
                          }}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            height: 34,
                            padding: "0 12px",
                            border: "none",
                            background: "transparent",
                            borderRadius: "var(--r-sm)",
                            cursor: "pointer",
                            color: "var(--text-2)",
                            fontSize: "var(--fs-body-sm)",
                            fontWeight: 600,
                          }}
                          onMouseEnter={(e) =>
                            (e.currentTarget.style.background =
                              "var(--surface-hover)")
                          }
                          onMouseLeave={(e) =>
                            (e.currentTarget.style.background = "transparent")
                          }
                        >
                          <Icon n="image" s={20} c="var(--green)" />
                          Photo
                        </button>
                        <Btn
                          size="sm"
                          style={{
                            marginLeft: "auto",
                            opacity: createposttext.trim() ? 1 : 0.7,
                          }}
                          onClick={() => {
                            settoggleNewPostModal({
                              toggle: true,
                              withImage: false,
                            });
                          }}
                        >
                          Post
                        </Btn>
                      </div>
                    </Card>
                  </Fragment>
                )}
                {paginatedPosts.count > 0 ? (
                  <div
                    className={`tw-w-full tw-bg-transparent tw-flex tw-flex-col tw-items-center tw-justify-center tw-gap-[0px] ${realmInfo.is_admin ? "tw-mt-[10px]" : "tw-mt-[0px]"}`}
                  >
                    {posts.map((mp: IPost) => {
                      return (
                        <Card
                          pad={10}
                          style={{ marginBottom: 8, width: "100%" }}
                          key={mp.post_id}
                          className={`cl-bleed tw-flex tw-justify-center tw-w-full${mp.content_type === "scene" ? " cl-scene-feed-surface" : ""}`}
                        >
                          <PostItem
                            key={mp.post_id}
                            isSharePreview={false}
                            inFeed
                            mp={mp}
                          />
                        </Card>
                      );
                    })}
                    {paginatedPosts.next && !loadError && (
                      <div
                        ref={divlazyloaderRef}
                        id="divlazyloader"
                        className="tw-bg-transparent tw-w-full tw-flex tw-items-center tw-justify-center tw-mt-[5px] tw-mb-[5px]"
                      >
                        <motion.div
                          animate={{
                            rotate: -360,
                          }}
                          transition={{
                            duration: 1,
                            repeat: Infinity,
                          }}
                          id="div_loader_request_conv"
                        >
                          <AiOutlineLoading3Quarters
                            style={{ fontSize: "20px" }}
                          />
                        </motion.div>
                      </div>
                    )}
                  </div>
                ) : loadError ? null : ispostsloaded ? (
                  <div className="tw-w-full tw-bg-transparent tw-flex tw-flex-col tw-items-center tw-justify-center tw-gap-[10px] tw-mt-[70px]">
                    <FaFileAlt style={{ fontSize: "60px", color: "#333333" }} />
                    <div className="tw-flex tw-flex-col tw-gap-[0px] tw-text-[#333333]">
                      <span className="tw-font-semibold cl-text-body">
                        No Posts yet
                      </span>
                    </div>
                  </div>
                ) : (
                  <div
                    className={`tw-w-full tw-bg-transparent tw-flex tw-flex-col tw-items-center tw-justify-center tw-gap-[0px]  ${realmInfo.is_admin ? "tw-mt-[10px]" : "tw-mt-[0px]"}`}
                  >
                    {Array.from({ length: 8 }, (_, i: number) => {
                      return (
                        <Card
                          pad={10}
                          style={{ marginBottom: 8, width: "100%" }}
                          key={i}
                          className="cl-bleed tw-flex tw-justify-center tw-w-full"
                        >
                          <PostItemLoader key={i} />
                        </Card>
                      );
                    })}
                  </div>
                )}
                {loadError && (
                  <Card
                    pad={12}
                    className="cl-bleed"
                    style={{ width: "100%", marginBottom: 8 }}
                  >
                    <div className="tw-flex tw-flex-col tw-items-start tw-gap-[8px] tw-text-left">
                      <span role="alert">Posts could not be loaded.</span>
                      <button
                        className="cl-profile-action-button--secondary cl-text-caption tw-p-[8px] tw-rounded-[12px] tw-cursor-pointer"
                        onClick={GetPostProcess}
                      >
                        Try again
                      </button>
                    </div>
                  </Card>
                )}
              </Fragment>
            )}
          </div>
        </div>
      </div>
    </CommunityDestinationAllowed.Provider>
  );
}

export default RealmProfile;
