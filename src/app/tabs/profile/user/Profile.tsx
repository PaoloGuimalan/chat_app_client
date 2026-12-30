import { ProfileEventsWidget } from "@/app/calendar/ProfileEvents";
/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  AuthenticationInterface,
  IDiaryPreview,
  ProfileUserInfoInterface,
} from "@/reusables/vars/interfaces";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate, useParams } from "react-router-dom";
import { IoArrowBack, IoClose } from "react-icons/io5";
import { TfiThought } from "react-icons/tfi";
import { BsThreeDots } from "react-icons/bs";
import { MdBlock, MdReport } from "react-icons/md";
import { useEffect, useMemo, useRef, useState } from "react";
import ReportModal from "@/app/widgets/modals/ReportModal";
import ConfirmModal from "@/app/widgets/modals/ConfirmModal";
import {
  ConfirmPrompt,
  removeConnectionPrompt,
  unfollowPrompt,
} from "@/app/widgets/modals/confirmPrompts";
import {
  AcceptContactRequest,
  ContactRequest,
  DeclineContactRequest,
  GetDiaryTotalRequest,
  BlockUserRequest,
  PokeUserRequest,
  CreateInitialConversation,
  FollowRealmRequest,
  UnfollowRealmRequest,
} from "@/reusables/hooks/requests";
// import jwtDecode from "jwt-decode";
import { FaBook } from "react-icons/fa6";
import { AiOutlineLoading3Quarters } from "react-icons/ai";
import { FaTransgender } from "react-icons/fa";
import { IoMale, IoFemale, IoTime } from "react-icons/io5";
import { MdCake } from "react-icons/md";
import { LuContact2, LuUserPlus, LuUsers } from "react-icons/lu";
import { motion } from "framer-motion";
import {
  formattedDateToWords,
  ordinal_suffix_of,
} from "@/reusables/hooks/reusable";
import { SET_MINIMIZED_CONVERSATION } from "@/redux/types";
import { BiCalendarEdit } from "react-icons/bi";
import { HiOutlinePencil } from "react-icons/hi";
import ProfilePicContainer from "./ProfilePicContainer";
import ProfileCoverContainer from "./ProfileCoverContainer";
import Skeleton from "react-loading-skeleton";
import { RiLock2Fill, RiVerifiedBadgeFill } from "react-icons/ri";
import PostsContainer from "./PostsContainer";
import SavesContainer from "./SavesContainer";
import ArchivesContainer from "./ArchivesContainer";
import SubmissionsContainer from "./SubmissionsContainer";
import { PiShareFat } from "react-icons/pi";
import { notifyRequestError } from "@/reusables/hooks/errormessages";

function Profile({
  profileInfo,
  GetProfileInfoProcess,
  isSharePage = false,
}: {
  profileInfo: ProfileUserInfoInterface;
  GetProfileInfoProcess: () => void;
  isSharePage?: boolean;
}) {
  const authentication: AuthenticationInterface = useSelector(
    (state: any) => state.authentication,
  );
  const screensizelistener = useSelector(
    (state: any) => state.screensizelistener,
  );
  const isMobileView = useMemo(
    () => screensizelistener.W < 800,
    [screensizelistener],
  );
  const alerts = useSelector((state: any) => state.alerts);
  const navigate = useNavigate();
  const params = useParams();
  const dispatch = useDispatch();

  const [isConnectionButtonsLoading, setisConnectionButtonsLoading] =
    useState<boolean>(false);
  // "?feed=archives" (e.g. from a Moment's "Archive" button) opens straight
  // on the Archives tab.
  const [feedmode, setfeedmode] = useState<string>(() =>
    new URLSearchParams(window.location.search).get("feed") === "archives"
      ? "archives"
      : "posts",
  );

  // Follow is entity->entity now, so a person can be followed exactly like a
  // page. Mirrored into local state so the button flips without a refetch.
  const [isFollowLoading, setisFollowLoading] = useState<boolean>(false);
  const [isFollowing, setisFollowing] = useState<boolean>(false);
  const [isFollowPending, setisFollowPending] = useState<boolean>(false);

  const [isPokeLoading, setisPokeLoading] = useState<boolean>(false);
  const [isBlockLoading, setisBlockLoading] = useState<boolean>(false);
  const [confirmBlock, setconfirmBlock] = useState<boolean>(false);
  const [isReportOpen, setisReportOpen] = useState<boolean>(false);
  // The pending confirm prompt, or null when nothing is being confirmed.
  // Holds the action itself so one modal can guard every destructive
  // button on this page - same shape the app's showDialog() call has.
  const [confirmAction, setconfirmAction] = useState<{
    prompt: ConfirmPrompt;
    run: () => void;
  } | null>(null);
  const [isOptionsToggled, setisOptionsToggled] = useState<boolean>(false);
  const optionsWrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        optionsWrapperRef.current &&
        !optionsWrapperRef.current.contains(event.target as Node)
      ) {
        setisOptionsToggled(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const diaryUsername =
    authentication.auth &&
    !isSharePage &&
    profileInfo.canView &&
    profileInfo.userID === params.userID &&
    authentication.user.userID &&
    profileInfo.id === authentication.user.userID
      ? profileInfo.userID
      : null;
  const [diaryPreview, setDiaryPreview] = useState<IDiaryPreview | null>(null);
  const connectionStats =
    authentication.auth &&
    !isSharePage &&
    profileInfo.canView &&
    profileInfo.userID === params.userID
      ? profileInfo.connectionStats
      : null;
  const isOwnProfile =
    authentication.auth &&
    profileInfo.entityID ===
      (authentication.active_entity_context?.id || authentication.user.entity_id);

  const divlazyloaderRef = useRef<HTMLDivElement | null>(null);
  const divcontentRef = useRef<HTMLDivElement | null>(null);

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
                // setpage((prev) => prev + 1);
              }
            }
          }
        };
      }
    }
  }, [divcontentRef, divlazyloaderRef, profileInfo]);

  useEffect(() => {
    setDiaryPreview(null);
    if (!diaryUsername) return;

    let active = true;
    GetDiaryTotalRequest()
      .then((response) => {
        if (active) setDiaryPreview(response);
      })
      .catch((err) => {
        if (active) console.log(err);
      });

    return () => {
      active = false;
    };
  }, [diaryUsername, profileInfo.id]);

  // Live-refresh when the person whose profile we're on answers a request we
  // sent them. Without this the page keeps showing "Pending"/"Requested" -
  // and, if they are private, an empty feed - until a manual reload, which is
  // exactly the moment the user is most likely to be watching.
  //
  // PostsContainer re-runs on a profileInfo change, so the feed follows on
  // its own once access opens up.
  useEffect(() => {
    if (!profileInfo?.entityID) return;

    // ONE relationship change fans out into several relay events - accepting
    // a contact request emits notifications, contactslist and
    // profile_relationship_updated - and each would otherwise re-run the
    // profile fetch (and, through profileInfo, the posts fetch too). Collapse
    // the burst into a single refresh on the trailing edge, so the last event
    // in the burst is the one that wins.
    let timer: ReturnType<typeof setTimeout> | null = null;

    const onRelay = (e: Event) => {
      const detail = (e as CustomEvent).detail || {};
      // On the viewer's own profile, a targeted post-commit event names the
      // counterpart but still changes the viewer's relationship totals.
      const affectsOwnProfile =
        isOwnProfile && detail.event === "profile_relationship_updated";
      if (
        !detail.entityID ||
        (!affectsOwnProfile && detail.entityID !== profileInfo.entityID)
      ) return;

      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        GetProfileInfoProcess();
      }, 300);
    };

    document.addEventListener("profile-events-relay", onRelay);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("profile-events-relay", onRelay);
    };
  }, [profileInfo?.entityID, params.userID, isOwnProfile]);

  //   useEffect(() => {
  //     GetProfileInfoProcess()
  //   },[])

  useEffect(() => {
    setisFollowing(Boolean(profileInfo?.is_follower));
    setisFollowPending(Boolean(profileInfo?.is_follow_pending));
  }, [profileInfo?.is_follower, profileInfo?.is_follow_pending]);

  const toggleFollowProcess = () => {
    if (!profileInfo?.entityID) return;
    setisFollowLoading(true);
    // The follow endpoint takes any entity target; entity_id is the general
    // alias (realm_id remains for pages).
    //
    // A pending request unfollows the same way an established follow does -
    // DELETE drops the row whatever its status, which is how the requester
    // cancels.
    const request =
      isFollowing || isFollowPending ? UnfollowRealmRequest : FollowRealmRequest;
    request({ entity_id: profileInfo.entityID })
      .then((response) => {
        if (!response) return;

        if (isFollowing || isFollowPending) {
          setisFollowing(false);
          setisFollowPending(false);
        } else if (response.is_pending) {
          // A private follow request does not become active until approved.
          setisFollowPending(true);
        } else {
          setisFollowing(true);
        }
        GetProfileInfoProcess();
      })
      .catch((err) => {
        console.log(err);
        notifyRequestError(
          err,
          isFollowing || isFollowPending
            ? "We couldn't unfollow this account."
            : "We couldn't follow this account.",
        );
      })
      .finally(() => setisFollowLoading(false));
  };

  // Following is cheap and reversible, so it goes straight through; dropping
  // a follow (or withdrawing a request) confirms first, matching the app.
  const requestToggleFollow = () => {
    if (!isFollowing && !isFollowPending) {
      toggleFollowProcess();
      return;
    }
    setconfirmAction({
      prompt: unfollowPrompt(`@${profileInfo.userID}`, false, isFollowPending),
      run: toggleFollowProcess,
    });
  };

  const initiateConnectionProcess = (mode: string) => {
    setisConnectionButtonsLoading(true);
    switch (mode) {
      case "add":
        ContactRequest(
          {
            entity_id: profileInfo?.entityID,
          },
          dispatch,
          alerts,
          (_: boolean) => {
            GetProfileInfoProcess();
            setisConnectionButtonsLoading(false);
          },
        );
        break;
      case "remove":
        DeclineContactRequest(
          {
            connection_id: profileInfo?.connection.connection_id,
            entity_id: profileInfo?.entityID,
            action: "remove",
          },
          dispatch,
          alerts,
          (_: boolean) => {
            GetProfileInfoProcess();
            setisConnectionButtonsLoading(false);
          },
        );
        break;
      case "accept":
        AcceptContactRequest(
          {
            connection_id: profileInfo?.connection.connection_id,
            entity_id: profileInfo?.entityID,
          },
          dispatch,
          alerts,
          (_: boolean) => {
            GetProfileInfoProcess();
            setisConnectionButtonsLoading(false);
          },
        );
        break;
      case "decline":
        DeclineContactRequest(
          {
            connection_id: profileInfo?.connection.connection_id,
            entity_id: profileInfo?.entityID,
            action: "decline",
          },
          dispatch,
          alerts,
          (_: boolean) => {
            GetProfileInfoProcess();
            setisConnectionButtonsLoading(false);
          },
        );
        break;
      case "cancel":
        DeclineContactRequest(
          {
            connection_id: profileInfo?.connection.connection_id,
            entity_id: profileInfo?.entityID,
            action: "remove",
          },
          dispatch,
          alerts,
          (_: boolean) => {
            GetProfileInfoProcess();
            setisConnectionButtonsLoading(false);
          },
        );
        break;
      default:
        setisConnectionButtonsLoading(false);
        break;
    }
  };

  const pokeUserProcess = () => {
    setisPokeLoading(true);
    PokeUserRequest(profileInfo.id, dispatch, alerts, setisPokeLoading);
  };

  const blockUserProcess = () => {
    if (!confirmBlock) {
      setconfirmBlock(true);
      return;
    }
    setisBlockLoading(true);
    BlockUserRequest(
      profileInfo.entityID,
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

  const genderIcons: any = {
    Male: <IoMale style={{ fontSize: "20px", color: "var(--text-2)" }} />,
    Female: <IoFemale style={{ fontSize: "17px", color: "var(--text-2)" }} />,
    Others: (
      <FaTransgender style={{ fontSize: "17px", color: "var(--text-2)" }} />
    ),
  };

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
    CreateInitialConversation(profileInfo.entityID)
      .then((response) => {
        if (response) {
          navigateToConversation(response);
        }
      })
      .catch((err) => {
        console.log(err);
      });
  };

  return profileInfo ? (
    <div
      ref={divcontentRef}
      className="cl-profile-page__shell tw-w-full tw-h-full tw-absolute tw-flex tw-flex-col tw-items-center tw-z-[2] tw-gap-[6px] tw-overflow-y-scroll x-scroll"
      data-share-page={isSharePage ? "true" : "false"}
    >
      {/* <button
        onClick={() => {
          navigate("/");
        }}
        className="tw-z-[10] tw-shadow-lg tw-bg-[var(--surface)] tw-fixed tw-top-[10px] tw-left-[10px] sm:tw-left-[20px] tw-h-full tw-max-h-[50px] tw-w-full tw-max-w-[50px] tw-rounded-full tw-border tw-border-[var(--border)] tw-flex tw-items-center tw-justify-center tw-text-[var(--text)] tw-cursor-pointer"
      >
        <IoArrowBack style={{ fontSize: "20px" }} />
      </button> */}
      {isSharePage && (
        <div className="cl-shared-profile-badge">
          <PiShareFat />
          <span>Shared profile</span>
        </div>
      )}
      <div className="cl-profile-page__hero tw-mb-[6px] tw-w-full tw-h-auto tw-min-h-[auto] sm:tw-min-h-[500px] tw-flex tw-flex-col tw-justify-start sm:tw-justify-center tw-items-center tw-py-[0px] sm:tw-py-[0px]">
        <ProfileCoverContainer
          userID={profileInfo.id}
          realm_id={null}
          coverphoto={profileInfo.coverphoto}
          type="profile"
          isAllowed={true}
          getpostprocess={() => {}} // GetPostProcess
        />
        <div className="cl-profile-picrow tw-w-[calc(100%-24px)] sm:tw-w-[calc(100%-80px)] tw-h-auto sm:tw-h-[150px] tw-bg-transparent tw-max-w-[calc(1200px-80px)] tw-flex tw-flex-col sm:tw-flex-row tw-items-center tw-justify-center tw-flex-wrap tw-pl-[12px] tw-pr-[12px] sm:tw-pl-[40px] sm:tw-pr-[40px]">
          <ProfilePicContainer
            userID={profileInfo.id}
            entityId={profileInfo.entityID}
            realm_id={null}
            profile={profileInfo.profile}
            name={`${profileInfo.fullname.firstName} ${profileInfo.fullname.lastName}`}
            type="profile"
            isAllowed={true}
            getpostprocess={() => {}} // GetPostProcess
          />
          <div className="cl-profile-identity tw-bg-transparent tw-flex tw-flex-col sm:tw-flex-row tw-flex-1 tw-h-auto sm:tw-h-full tw-items-center">
            <div className="cl-profile-identity__meta tw-flex tw-flex-1 tw-flex-col tw-items-center sm:tw-items-start tw-justify-center tw-h-full tw-p-[16px] tw-sm:p-[0px]">
              <span className="cl-identity-name cl-text-hero tw-font-bold tw-flex tw-items-center tw-gap-[5px]">
                <span>
                  {profileInfo.fullname.firstName}
                  {profileInfo.fullname.middleName == "N/A"
                    ? ""
                    : ` ${profileInfo.fullname.middleName}`}{" "}
                  {profileInfo.fullname.lastName}
                </span>
                {profileInfo.isBadged && (
                  <RiVerifiedBadgeFill size={18} color="var(--brand)" />
                )}
                {profileInfo.isPrivate && (
                  <RiLock2Fill size={18} color="var(--text-2)" />
                )}
              </span>
              <span className="cl-text-body tw-break-all tw-mb-[14px]">
                {profileInfo.email}
              </span>
              <span className="cl-text-body tw-break-all">
                @{profileInfo.userID}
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
              {authentication.auth &&
                authentication.user.username !== params.userID && (
                  <div className="tw-w-flex sm:tw-w-auto tw-w-full sm:tw-pb-[0px] tw-pb-[20px] sm:tw-pr-[5px] tw-pr-[0px]">
                    <button
                      disabled={isFollowLoading}
                      onClick={requestToggleFollow}
                      className={`${
                        isFollowing || isFollowPending
                          ? "cl-profile-action-button--secondary"
                          : "cl-profile-action-button"
                      } tw-cursor-pointer tw-font-semibold tw-font-Inter tw-p-[8px] tw-pl-[10px] tw-pr-[10px] tw-rounded-[12px] cl-text-caption`}
                    >
                      {isFollowLoading ? (
                        <motion.div
                          animate={{ rotate: -360 }}
                          transition={{ duration: 1, repeat: Infinity }}
                          id="div_loader_request_nano_light"
                        >
                          <AiOutlineLoading3Quarters
                            style={{ fontSize: "15px" }}
                          />
                        </motion.div>
                      ) : isFollowing ? (
                        "Following"
                      ) : isFollowPending ? (
                        "Requested"
                      ) : (
                        "Follow"
                      )}
                    </button>
                  </div>
                )}
              {authentication.auth &&
                authentication.user.username !== params.userID &&
                profileInfo.connection.is_connection_present !== null && (
                  <div className="tw-w-flex sm:tw-w-auto tw-w-full sm:tw-pb-[0px] tw-pb-[20px]">
                    {/* for add friend button */}
                    {!profileInfo.connection.is_connection_present ? (
                      <button
                        disabled={isConnectionButtonsLoading}
                        onClick={() => {
                          initiateConnectionProcess("add");
                        }}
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
                          "Add Contact"
                        )}
                      </button>
                    ) : profileInfo.connection.is_connection_handshaked ? (
                      <div className="tw-flex tw-gap-[5px] tw-flex-wrap tw-justify-center tw-items-center">
                        <button
                          disabled={isConnectionButtonsLoading}
                          onClick={() => {
                            setconfirmAction({
                              prompt: removeConnectionPrompt(
                                `@${profileInfo.userID}`,
                                false,
                              ),
                              run: () => initiateConnectionProcess("remove"),
                            });
                          }}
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
                        <button
                          disabled={isPokeLoading}
                          onClick={() => {
                            pokeUserProcess();
                          }}
                          className="cl-profile-action-button--secondary tw-cursor-pointer tw-font-semibold tw-font-Inter tw-p-[8px] tw-pl-[10px] tw-pr-[10px] tw-rounded-[12px] cl-text-caption"
                        >
                          {isPokeLoading ? (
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
                            "Poke"
                          )}
                        </button>
                      </div>
                    ) : profileInfo.connection.is_user_connection_initiator ? (
                      <button
                        disabled={isConnectionButtonsLoading}
                        onClick={() => {
                          initiateConnectionProcess("cancel");
                        }}
                        className="cl-profile-action-button--danger tw-cursor-pointer tw-font-semibold tw-font-Inter tw-p-[8px] tw-pl-[10px] tw-pr-[10px] tw-rounded-[12px] cl-text-caption"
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
                          "Cancel Request"
                        )}
                      </button>
                    ) : (
                      <div className="tw-flex tw-gap-[5px] tw-flex-wrap tw-justify-center tw-items-center">
                        <button
                          disabled={isConnectionButtonsLoading}
                          onClick={() => {
                            initiateConnectionProcess("accept");
                          }}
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
                            "Accept"
                          )}
                        </button>
                        <button
                          disabled={isConnectionButtonsLoading}
                          onClick={() => {
                            initiateConnectionProcess("decline");
                          }}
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
                            "Decline"
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              {authentication.auth &&
                profileInfo.entityID !== authentication.user.entity_id && (
                  <div className="tw-flex tw-gap-[5px] tw-pl-[5px] tw-flex-wrap tw-justify-center tw-items-center">
                    <button
                      onClick={() => {
                        if (profileInfo.connection.is_connection_handshaked) {
                          navigateToConversation(
                            profileInfo.connection.connection_id,
                          );
                        } else {
                          CreateConversationProcess();
                        }
                      }}
                      className="cl-profile-action-button tw-cursor-pointer tw-font-semibold tw-font-Inter tw-p-[8px] tw-pl-[10px] tw-pr-[10px] tw-rounded-[12px] cl-text-caption"
                    >
                      Message
                    </button>
                  </div>
                )}
              {authentication.auth &&
                authentication.user.username !== params.userID && (
                  <div
                    ref={optionsWrapperRef}
                    className="cl-profile-actions__menu tw-relative tw-flex tw-items-center sm:tw-pb-[0px] tw-pb-[20px]"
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
                        <button
                          disabled={isBlockLoading}
                          onClick={() => {
                            blockUserProcess();
                          }}
                          className="cl-post-options-button cl-post-options-button--danger tw-items-center cl-text-caption tw-flex tw-gap-[2px] tw-cursor-pointer tw-p-[7px] tw-font-Inter tw-border-none tw-rounded-sm tw-bg-transparent"
                        >
                          <MdBlock
                            size={15}
                            style={{ marginLeft: "-1px", marginRight: "4px" }}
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
                              style={{ marginLeft: "-1px", marginRight: "4px" }}
                            />
                            <span>Cancel block</span>
                          </button>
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
                            style={{ marginLeft: "-1px", marginRight: "4px" }}
                          />
                          <span>Report</span>
                        </button>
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
          targetType="user"
          targetId={profileInfo.entityID}
          onClose={() => setisReportOpen(false)}
        />
      )}
      {confirmAction && (
        <ConfirmModal
          {...confirmAction.prompt}
          onClose={() => setconfirmAction(null)}
          onConfirm={() => {
            // Closed before the request fires: the button it guards already
            // renders its own spinner, so keeping the modal up would just
            // hide that feedback behind an overlay.
            const { run } = confirmAction;
            setconfirmAction(null);
            run();
          }}
        />
      )}
      <div className="cl-profile-page__content cl-bleed-host tw-bg-transparent tw-max-w-[1200px] tw-w-[calc(100%-24px)] sm:tw-w-[98%] tw-flex tw-flex-col md:tw-flex-row tw-gap-[10px] tw-items-stretch md:tw-items-start">
        <div className="cl-profile-page__sidebar tw-bg-transparent tw-w-full tw-flex tw-flex-col tw-gap-[8px] tw-items-center md:tw-sticky tw-top-[10px] tw-max-w-[100%] md:tw-max-w-[400px]">
          <div className="cl-profile-surface tw-w-full tw-h-fit tw-flex">
            <div className="tw-w-full tw-p-[18px] tw-flex tw-flex-col tw-items-start tw-gap-[12px]">
              {profileInfo.gender && (
                <div className="tw-flex tw-flex-row tw-gap-[5px] tw-items-center">
                  {genderIcons[profileInfo.gender]}
                  <span className="cl-text-body tw-font-semibold">
                    {profileInfo.gender}
                  </span>
                </div>
              )}
              <div className="tw-flex tw-flex-row tw-gap-[5px] tw-items-center">
                <IoTime style={{ fontSize: "20px", color: "var(--text-2)" }} />
                <span className="cl-text-body">Joined </span>
                <span className="cl-text-body tw-font-semibold tw-text-left">
                  {formattedDateToWords(profileInfo.dateCreated.date)}
                </span>
              </div>
              <div className="tw-flex tw-flex-row tw-gap-[5px] tw-items-center tw-mt-[2px]">
                <MdCake
                  style={{
                    fontSize: "20px",
                    color: "var(--text-2)",
                    marginTop: "-4px",
                  }}
                />
                <span className="cl-text-body">Born in </span>
                <span className="cl-text-body tw-font-semibold tw-text-left">
                  {profileInfo.birthdate
                    ? `${ordinal_suffix_of(
                        parseInt(profileInfo.birthdate.day),
                      )} of 
                    ${profileInfo.birthdate.month} ${
                      profileInfo.birthdate.year
                    }`
                    : "not provided"}
                </span>
              </div>
            </div>
          </div>
          {connectionStats && (
            <section
              aria-label="Contact and follower counts"
              className="cl-profile-surface tw-w-full tw-h-fit tw-flex"
            >
              <ul className="tw-m-0 tw-list-none tw-w-full tw-p-[18px] tw-flex tw-flex-col tw-items-start tw-gap-[12px]">
                {[
                  {
                    count: connectionStats.connectionCount,
                    prefix: "Connected with",
                    label: "contact",
                    Icon: LuContact2,
                  },
                  {
                    count: connectionStats.followerCount,
                    prefix: "Followed by",
                    label: "profile",
                    Icon: LuUserPlus,
                  },
                  {
                    count: connectionStats.mutualConnectionCount,
                    prefix: "You share",
                    label: "contact",
                    Icon: LuUsers,
                  },
                ].map(({ count, prefix, label, Icon }) =>
                  count == null ? null : (
                    <li
                      key={prefix}
                      className="tw-flex tw-max-w-full tw-flex-row tw-gap-[5px] tw-items-center"
                    >
                      <Icon
                        aria-hidden="true"
                        size={20}
                        color="var(--text-2)"
                        className="tw-shrink-0"
                      />
                      <span className="cl-text-body tw-min-w-0 tw-truncate">
                        {prefix}{" "}
                        <strong className="tw-font-semibold">
                          {count.toLocaleString()} {label}{count === 1 ? "" : "s"}
                        </strong>
                      </span>
                    </li>
                  ),
                )}
              </ul>
            </section>
          )}
          {diaryUsername && (
            <div className="cl-profile-surface tw-h-fit tw-w-full tw-flex">
              <div className="tw-w-full tw-p-[18px] tw-flex tw-flex-col tw-items-start tw-gap-[12px]">
                <div className="tw-w-full tw-flex">
                  <div className="tw-flex tw-flex-row tw-flex-1 tw-gap-[5px] tw-items-center">
                    <FaBook
                      style={{ fontSize: "17px", color: "var(--text-2)" }}
                    />
                    <span className="cl-text-body tw-font-semibold">Diary</span>
                  </div>
                  <Link
                    to={`/${diaryUsername}/diary`}
                    className="cl-text-caption tw-text-[var(--brand)]"
                  >
                    View
                  </Link>
                </div>
                <div className="tw-flex tw-flex-row tw-gap-[5px] tw-items-center tw-mt-[2px]">
                  <BiCalendarEdit
                    style={{
                      fontSize: "20px",
                      color: "var(--text-2)",
                      marginTop: "-4px",
                    }}
                  />
                  {diaryPreview ? (
                    diaryPreview.latest_entry ? (
                      <span className="cl-text-body">
                        Latest entry on{" "}
                        <span className="cl-text-body tw-font-semibold tw-text-left">
                          {formattedDateToWords(
                            diaryPreview.latest_entry,
                            "YYYY-MM-DD",
                          )}
                        </span>
                      </span>
                    ) : (
                      <span className="cl-text-body">
                        Write your first entry
                      </span>
                    )
                  ) : (
                    <Skeleton
                      className="tw-max-w-full tw-h-[18px]"
                      containerClassName="tw-w-[180px] -tw-mt-[5px]"
                      height="15px"
                      baseColor="var(--surface-3)"
                      highlightColor="var(--surface-hover)"
                      count={1}
                    />
                  )}
                </div>
                <div className="tw-flex tw-flex-row tw-gap-[5px] tw-items-center">
                  <HiOutlinePencil
                    style={{ fontSize: "20px", color: "var(--text-2)" }}
                  />
                  {diaryPreview ? (
                    <span className="cl-text-body">
                      {diaryPreview.total_entries}{" "}
                      {diaryPreview.total_entries > 1 ? "entries" : "entry"}{" "}
                      made{" "}
                    </span>
                  ) : (
                    <Skeleton
                      className="tw-max-w-full tw-h-[18px]"
                      containerClassName="tw-w-[200px] -tw-mt-[5px]"
                      height="15px"
                      baseColor="var(--surface-3)"
                      highlightColor="var(--surface-hover)"
                      count={1}
                    />
                  )}
                </div>
                {diaryPreview && diaryPreview.top_tags.length > 0 && (
                  <div className="tw-w-full tw-flex tw-flex-wrap tw-gap-[10px]">
                    <div className="tw-flex tw-flex-row tw-gap-[5px] tw-items-center tw-mt-[2px]">
                      <TfiThought
                        style={{
                          fontSize: "20px",
                          color: "var(--text-2)",
                          marginTop: "-4px",
                        }}
                      />
                      <span className="cl-text-body">
                        You've been writing a lot about:
                      </span>
                    </div>
                    <motion.div
                      initial={{
                        paddingLeft: isMobileView ? "20px" : "20px",
                      }}
                      animate={{
                        paddingLeft: isMobileView ? "20px" : "20px",
                      }}
                      className="tw-flex tw-flex-wrap tw-gap-[6px]"
                    >
                      {diaryPreview.top_tags.map((mp) => {
                        return (
                          <div
                            key={mp.id}
                            className="tw-p-[6px] tw-pl-[10px] tw-pr-[10px] tw-bg-[var(--surface-2)] tw-rounded-[12px] tw-border tw-border-[var(--border)]"
                          >
                            <span className="cl-text-caption tw-font-Inter tw-font-semibold tw-text-[var(--text)]">
                              {mp.name}
                            </span>
                          </div>
                        );
                      })}
                    </motion.div>
                  </div>
                )}
              </div>
            </div>
          )}
          {profileInfo.canView && <ProfileEventsWidget entityId={profileInfo.entityID} />}
        </div>
        <div className="cl-profile-page__feed tw-w-full tw-pb-[12px] tw-flex tw-flex-col tw-items-center tw-gap-[4px]">
          {params.userID === authentication.user.username && (
            <div className="cl-profile-surface cl-profile-page__feed-nav tw-w-full tw-h-fit tw-flex tw-mb-[6px]">
              <motion.div
                initial={{
                  justifyContent: isMobileView ? "center" : "start",
                }}
                animate={{
                  justifyContent: isMobileView ? "center" : "start",
                }}
                className="tw-w-full tw-p-[10px] tw-flex tw-flex-row tw-flex-wrap tw-items-center tw-gap-[4px]"
              >
                <motion.button
                  initial={{
                    backgroundColor:
                      feedmode === "posts"
                        ? "var(--brand-soft)"
                        : "transparent",
                    color:
                      feedmode === "posts" ? "var(--brand)" : "var(--text-2)",
                  }}
                  animate={{
                    backgroundColor:
                      feedmode === "posts"
                        ? "var(--brand-soft)"
                        : "transparent",
                    color:
                      feedmode === "posts" ? "var(--brand)" : "var(--text-2)",
                  }}
                  onClick={() => {
                    setfeedmode("posts");
                  }}
                  className="cl-profile-tab-button tw-flex tw-flex-row tw-gap-[5px] tw-items-center tw-font-Inter tw-p-[6px] tw-px-[10px] tw-cursor-pointer tw-rounded-md tw-border-none"
                >
                  <span className="cl-text-caption tw-font-semibold">
                    Posts
                  </span>
                </motion.button>
                <motion.button
                  initial={{
                    backgroundColor:
                      feedmode === "saves"
                        ? "var(--brand-soft)"
                        : "transparent",
                    color:
                      feedmode === "saves" ? "var(--brand)" : "var(--text-2)",
                  }}
                  animate={{
                    backgroundColor:
                      feedmode === "saves"
                        ? "var(--brand-soft)"
                        : "transparent",
                    color:
                      feedmode === "saves" ? "var(--brand)" : "var(--text-2)",
                  }}
                  onClick={() => {
                    setfeedmode("saves");
                  }}
                  className="cl-profile-tab-button tw-flex tw-flex-row tw-gap-[5px] tw-items-center tw-font-Inter tw-p-[6px] tw-px-[10px] tw-cursor-pointer tw-rounded-md tw-border-none"
                >
                  <span className="cl-text-caption tw-font-semibold">
                    Saves
                  </span>
                </motion.button>
                <motion.button
                  initial={{
                    backgroundColor:
                      feedmode === "archives"
                        ? "var(--brand-soft)"
                        : "transparent",
                    color:
                      feedmode === "archives"
                        ? "var(--brand)"
                        : "var(--text-2)",
                  }}
                  animate={{
                    backgroundColor:
                      feedmode === "archives"
                        ? "var(--brand-soft)"
                        : "transparent",
                    color:
                      feedmode === "archives"
                        ? "var(--brand)"
                        : "var(--text-2)",
                  }}
                  onClick={() => {
                    setfeedmode("archives");
                  }}
                  className="cl-profile-tab-button tw-flex tw-flex-row tw-gap-[5px] tw-items-center tw-font-Inter tw-p-[6px] tw-px-[10px] tw-cursor-pointer tw-rounded-md tw-border-none"
                >
                  <span className="cl-text-caption tw-font-semibold">
                    Archives
                  </span>
                </motion.button>
                {authentication.active_entity_context.id === profileInfo.entityID && <button onClick={() => setfeedmode("submissions")} className="cl-profile-tab-button tw-border-none tw-rounded-md tw-p-[6px] tw-px-[10px] tw-cursor-pointer tw-text-[var(--text-2)]" style={{ background: feedmode === "submissions" ? "var(--brand-soft)" : "transparent" }}>Submissions</button>}
              </motion.div>
            </div>
          )}
          {feedmode === "posts" && (
            <PostsContainer
              profileInfo={profileInfo}
              hideComposer={isSharePage}
            />
          )}
          {feedmode === "saves" && <SavesContainer profileInfo={profileInfo} />}
          {feedmode === "submissions" && <SubmissionsContainer ownerEntityId={profileInfo.entityID} />}
          {feedmode === "archives" && (
            <ArchivesContainer profileInfo={profileInfo} />
          )}
        </div>
      </div>
    </div>
  ) : (
    <div className="cl-profile-page__shell tw-w-full tw-h-full tw-absolute tw-flex tw-flex-col tw-items-center tw-z-[2] tw-gap-[10px]">
      <button
        onClick={() => {
          navigate("/");
        }}
        className="tw-z-[100] tw-shadow-lg tw-bg-[var(--surface)] tw-fixed tw-top-[10px] tw-left-[10px] sm:tw-left-[20px] tw-h-full tw-max-h-[50px] tw-w-full tw-max-w-[50px] tw-rounded-full tw-border tw-border-[var(--border)] tw-flex tw-items-center tw-justify-center tw-text-[var(--text)] tw-cursor-pointer"
      >
        <IoArrowBack style={{ fontSize: "20px" }} />
      </button>
      <div className="tw-w-full tw-h-full tw-flex tw-flex-col tw-gap-[15px] tw-items-center tw-justify-center">
        <motion.div
          animate={{
            rotate: -360,
          }}
          transition={{
            duration: 1,
            repeat: Infinity,
          }}
          id="div_loader_request"
        >
          <AiOutlineLoading3Quarters style={{ fontSize: "25px" }} />
        </motion.div>
      </div>
    </div>
  );
}

export default Profile;
