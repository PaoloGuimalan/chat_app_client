import { hasRoleManagementCapabilities } from "@/app/tabs/realms/manage/manageTabs";
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/exhaustive-deps */
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { compareMessagesDesc } from "@/reusables/hooks/reusable";
import "../../../styles/styles.css";
import { motion } from "framer-motion";
import GroupChatIcon from "../../../assets/imgs/group-chat-icon.jpg";
import { FcVideoCall, FcAddImage } from "react-icons/fc"; //FcInfo
import { BiSolidInfoCircle, BiSolidPhoneCall, BiWindows } from "react-icons/bi";
import {
  RiAddCircleFill,
  RiInboxArchiveFill,
  RiInboxUnarchiveFill,
} from "react-icons/ri";
import { IoArrowBack, IoDocumentOutline, IoSend } from "react-icons/io5";
import { MdAudiotrack, MdDelete, MdGraphicEq } from "react-icons/md";
import { AiOutlineClose } from "react-icons/ai"; //AiFillInfoCircle
import { checkIfValid } from "../../../reusables/hooks/validatevariables";
import {
  CallRequest,
  ConversationInfoRequest,
  InitConversationListRequest,
  InitConversationRequest,
  IsTypingBroadcastRequest,
  SeenMessageRequest,
  SendFilesRequest,
  SendMessageRequest,
  UpdateChatHistoryRequest,
} from "../../../reusables/hooks/requests";
import { useDispatch, useSelector } from "react-redux";
import { AiOutlineLoading3Quarters } from "react-icons/ai";
import {
  isUserOnline,
  makeid,
  timeSince,
} from "../../../reusables/hooks/reusable";
import { pickFiles } from "../../../reusables/hooks/pickFiles";
import { useDragAndDrop } from "../../../reusables/hooks/useDragAndDrop";
import { useLinkPreview } from "../../../reusables/hooks/useLinkPreview";
import LinkPreviewCard from "../../reusables/LinkPreviewCard";
import {
  CHECK_AND_ADD_NEW_CALL_LIST_WINDOW,
  CLOSE_MINIMIZED_CONVERSATION,
  REMOVE_CONVERSATION,
  // MEDIA_MY_VIDEO_HOLDER,
  // MEDIA_TRACK_HOLDER,
  // REMOVE_REJECTED_CALL_LIST,
  // SET_CALLS_LIST,
  SET_CONVERSATION_SETUP,
  SET_MESSAGES_LIST_OVERRIDE,
  SET_MINIMIZED_CONVERSATION,
  SET_MUTATE_ALERTS,
  SET_PENDING_MESSAGES_LIST,
  SET_PREVIEW_PARTICIPANTS_BULK,
} from "../../../redux/types";
import { useLocation, useNavigate } from "react-router-dom";
import ContentHandler from "./partials/ContentHandler";
import { endsSenderRun, startsSenderRun } from "@/reusables/hooks/messageRuns";
import MessageContent from "./partials/MessageContent";
import { messagePreviewText } from "./partials/messagepreview";
import { eventMessageReplySummary } from "@/app/calendar/EventAnnouncement";
import TabAudioVisualizerCanvas from "./partials/TabAudioVisualizerCanvas";
import TabAudioVisualizerControl from "./partials/TabAudioVisualizerControl";
import {
  cycleVisualizerStyle,
  getVisualizerStyle,
  subscribeVisualizerStyle,
  VisualizerStyle,
} from "@/reusables/hooks/mediaVisualizerBus";
import ConversationInfoModal from "@/app/widgets/modals/Conversation/ConversationInfoModal";
import {
  AuthenticationInterface,
  ConversationInfoInterface,
  IPreviewParicipants,
} from "@/reusables/vars/interfaces";
import IsTypingLoader from "./partials/IsTypingLoader";
import { useThreadScroll } from "@/reusables/hooks/useThreadScroll";
import { useUnreadDivider } from "@/reusables/hooks/unreadDivider";
import UnreadDividerLine from "./partials/UnreadDividerLine";
import { FaHashtag, FaLock } from "react-icons/fa6";
import { conversationsetupstate } from "@/redux/actions/states";
import { IoMdClose, IoMdSettings } from "react-icons/io";
import CachedImage from "@/app/reusables/cachers/CachedImage";
import { Avatar } from "@/reusables/design";
import { limitFor } from "@/reusables/vars/uploads";
import SendingLabel from "./partials/SendingLabel";
import FullscreenImageViewer from "@/app/reusables/FullscreenImageViewer";
import VideoPlayer from "@/app/reusables/VideoPlayer";

// {
//     "conversationid": "26177616789363146166",
//     "userdetails": {
//         "userID": "",
//         "fullname": {
//             "firstName": "",
//             "middleName": "",
//             "lastName": ""
//         },
//         "profile": ""
//     },
//     "groupdetails": {
//         "_id": "26177616789363146166",
//         "serverID": null,
//         "groupID": "26177616789363146166",
//         "profile": "N/A",
//         "dateCreated": {
//             "date": "",
//             "time": ""
//         },
//         "createdBy": "paologuimalan",
//         "type": "group",
//         "privacy": true,
//         "groupName": "My Accounts",
//         "receivers": []
//     },
//     "type": "group"
// }

function Conversation({
  conversationsetup,
  theme,
  isMinimized,
  setIsChatOpen,
}: any) {
  const authentication: AuthenticationInterface = useSelector(
    (state: any) => state.authentication,
  );
  // const mediatrackholder = useSelector((state: any) => state.mediatrackholder);
  const pendingcallalerts = useSelector(
    (state: any) => state.pendingcallalerts,
  );
  const callslist = useSelector((state: any) => state.callslist);
  const pendingmessageslist = useSelector(
    (state: any) => state.pendingmessageslist,
  );
  const messageslist = useSelector((state: any) => state.messageslist);
  const screensizelistener = useSelector(
    (state: any) => state.screensizelistener,
  );
  const pathnamelistener = useSelector((state: any) => state.pathnamelistener);
  // const callslist = useSelector((state: any) => state.callslist);
  const activeuserslist = useSelector((state: any) => state.activeuserslist);
  const istypinglist = useSelector((state: any) => state.istypinglist);
  const activeusersmapper = activeuserslist.map((mp: any) => mp._id);

  const previewparticipants: IPreviewParicipants[] = useSelector(
    (state: any) => state.previewparticipants,
  );

  const getChannelPreviewParticipants = (channelID: string) => {
    return previewparticipants.filter(
      (flt: IPreviewParicipants) => flt.channelID === channelID,
    );
  };

  const activeuserSpecific =
    conversationsetup.type == "single" &&
    activeuserslist.filter(
      (flt: any) => flt._id == conversationsetup.userdetails._id,
    );
  const filteredistypinglist = useMemo(
    () =>
      istypinglist.filter(
        (flt: any) => flt.conversationID === conversationsetup.conversationid,
      ),
    [conversationsetup, istypinglist],
  );

  const conversationType = useMemo(
    () => conversationsetup.type,
    [conversationsetup],
  );
  const isServerConversation = conversationType === "channel";
  const [mentionState, setMentionState] = useState<{
    open: boolean;
    query: string;
    start: number;
  }>({
    open: false,
    query: "",
    start: -1,
  });
  const [mentionActiveIndex, setMentionActiveIndex] = useState(0);
  const isCompactConversation = screensizelistener.W <= 799;
  const conversationHeaderIconSize = isCompactConversation ? "18px" : "20px";
  const conversationHeaderActionIconSize = isCompactConversation
    ? "17px"
    : "19px";
  const conversationHeaderPrimaryIconSize = isCompactConversation
    ? "21px"
    : "25px";
  const conversationMenuIconSize = isCompactConversation ? "18px" : "20px";
  const conversationFileIconSize = isCompactConversation ? "34px" : "40px";
  const conversationComposerIconSize = isCompactConversation ? "22px" : "25px";
  const conversationCloseIconSize = isCompactConversation ? "16px" : "18px";
  const conversationLoadingIconSize = isCompactConversation ? "20px" : "25px";

  const conversationIdentityKey = useMemo(() => {
    const userID = conversationsetup.userdetails?._id ?? "";
    const groupID = conversationsetup.groupdetails?.groupID ?? "";
    return [
      conversationsetup.conversationid ?? "",
      conversationsetup.type ?? "",
      userID,
      groupID,
    ].join("|");
  }, [
    conversationsetup.conversationid,
    conversationsetup.type,
    conversationsetup.userdetails?._id,
    conversationsetup.groupdetails?.groupID,
  ]);

  const [messageValue, setmessageValue] = useState<string>("");
  const [conversationList, setconversationList] = useState<any[]>([]);
  const [totalMessages, settotalMessages] = useState<number>(0);
  const [isLoading, setisLoading] = useState<boolean>(true);
  const [isReplying, setisReplying] = useState<any>({
    isReply: false,
    replyingTo: "",
  });
  const [isalreadytyping, setisalreadytyping] = useState<boolean>(false);
  // base holds an object URL (from URL.createObjectURL(file)) for preview;
  // file is the real File sent to the server. Revoke base on removal/send.
  const [imgList, setimgList] = useState<any[]>([]);
  const [nonImgList, setnonImgList] = useState<any[]>([]);

  const [page, setpage] = useState<number>(1);
  const [range, setrange] = useState<number>(20);
  const [incrementer, setincrementer] = useState<number>(1);

  // Where reading stopped when this visit opened the thread: the "N unread
  // messages" divider (see hooks/unreadDivider).
  const unreadDivider = useUnreadDivider({
    conversationKey: conversationIdentityKey,
    isLoading,
    list: conversationList,
    // The same test the lazy loader renders on: older pages remain.
    hasOlder: totalMessages > page * range,
    selfIds: [
      authentication.user?.entity_id,
      authentication.active_entity_context?.id,
      authentication.user?.userID,
    ],
  });

  const [toggleConversationInfoModal, settoggleConversationInfoModal] =
    useState<boolean>(false);
  const [conversationinfo, setconversationinfo] =
    useState<ConversationInfoInterface | null>(null);
  const [toggleMenu, settoggleMenu] = useState<boolean>(false);
  const [visualizerStyle, setvisualizerStyle] = useState<VisualizerStyle>(
    getVisualizerStyle(),
  );
  useEffect(() => subscribeVisualizerStyle(setvisualizerStyle), []);
  const callRequestInFlightRef = useRef<Set<string>>(new Set());
  const normalizeNamePart = (value: any) => {
    if (!value || value === "N/A") {
      return "";
    }

    return String(value).trim();
  };
  const conversationMentionMembers = useMemo(() => {
    const currentUserID = authentication.user?.userID ?? "";
    const members = conversationinfo?.usersWithInfo ?? [];
    const mappedMembers = members
      .filter((member) => member._id !== currentUserID)
      .map((member) => {
        const fullName = [
          normalizeNamePart(member.fullname?.firstName),
          normalizeNamePart(member.fullname?.middleName),
          normalizeNamePart(member.fullname?.lastName),
        ]
          .filter(Boolean)
          .join(" ")
          .trim();

        return {
          ...member,
          mentionLabel:
            member.userID || member.fullname?.firstName || "someone",
          displayName: fullName || member.fullname?.firstName || "Someone",
        };
      })
      .filter(
        (member, index, self) =>
          self.findIndex((item) => item._id === member._id) === index,
      );

    return conversationType === "single"
      ? mappedMembers.slice(0, 1)
      : mappedMembers;
  }, [
    authentication.user?.userID,
    conversationType,
    conversationinfo?.usersWithInfo,
  ]);

  const getMemberInfo = (userID: string) => {
    if (!conversationinfo) {
      return "Someone";
    }

    const member = conversationinfo.usersWithInfo.filter(
      (flt) => flt._id === userID,
    );

    if (member.length > 0) {
      return member[0].fullname.firstName;
    }

    return "Someone";
  };

  const getMemberMentionLabel = (member: any) => {
    return member?.userID || member?.fullname?.firstName || "someone";
  };

  const getMemberFullName = (member: any) => {
    const fullName = [
      normalizeNamePart(member?.fullname?.firstName),
      normalizeNamePart(member?.fullname?.middleName),
      normalizeNamePart(member?.fullname?.lastName),
    ]
      .filter(Boolean)
      .join(" ")
      .trim();

    return fullName || member?.fullname?.firstName || "Someone";
  };

  const closeMentionSuggestions = () => {
    setMentionState({
      open: false,
      query: "",
      start: -1,
    });
    setMentionActiveIndex(0);
  };

  const updateMentionSuggestions = (
    value: string,
    cursorPosition: number = value.length,
  ) => {
    const beforeCursor = value.slice(0, cursorPosition);
    const mentionMatch = beforeCursor.match(/(^|\s)@([^\s@]*)$/);

    if (!mentionMatch) {
      closeMentionSuggestions();
      return;
    }

    setMentionState({
      open: true,
      query: mentionMatch[2] ?? "",
      start: beforeCursor.lastIndexOf("@"),
    });
    setMentionActiveIndex(0);
  };

  const insertMentionAtCursor = (member: any) => {
    const textarea = inputMessageRef.current;
    if (!textarea || mentionState.start < 0) return;

    const selectionStart = textarea.selectionStart ?? messageValue.length;
    const selectionEnd = textarea.selectionEnd ?? selectionStart;
    const mentionText = `@${getMemberMentionLabel(member)} `;
    const before = messageValue.slice(0, mentionState.start);
    const after = messageValue.slice(selectionEnd);
    const nextValue = `${before}${mentionText}${after}`;

    setmessageValue(nextValue);
    closeMentionSuggestions();

    requestAnimationFrame(() => {
      textarea.focus();
      const nextCursor = (before + mentionText).length;
      textarea.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const isConversationDisabled = useMemo(() => {
    if (conversationinfo?.users) {
      if (conversationinfo.users.length > 0) {
        return isLoading;
      } else {
        return true;
      }
    } else {
      return true;
    }
  }, [conversationinfo, isLoading]);

  const mentionSuggestions = useMemo(() => {
    const normalizedQuery = mentionState.query.trim().toLowerCase();

    return conversationMentionMembers
      .filter((member) => {
        if (!normalizedQuery) return true;

        const mentionLabel = getMemberMentionLabel(member).toLowerCase();
        const displayName = getMemberFullName(member).toLowerCase();
        return (
          mentionLabel.includes(normalizedQuery) ||
          displayName.includes(normalizedQuery)
        );
      })
      .slice(0, 6);
  }, [conversationMentionMembers, mentionState.query]);

  const [fullImageScreen, setfullImageScreen] = useState<any>({
    preview: "",
    toggle: false,
  });

  const urllocation = useLocation();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const divcontentRef = useRef<HTMLDivElement | null>(null);
  const divlazyloaderRef = useRef<HTMLDivElement | null>(null);
  // Following new messages and the slide-in - see useThreadScroll. This
  // thread has no jump button, so only the following half is used.
  const thread = useThreadScroll(divcontentRef);
  // Handed to media loaders, which call it once their size is known.
  const scrollBottom = thread.follow;
  // const inputMessageRef = useRef<HTMLInputElement | null>(null);
  const inputMessageRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (isalreadytyping) {
      setTimeout(() => {
        setisalreadytyping(false);
      }, 5000);
    }
  }, [isalreadytyping]);

  const ConversationInfoProcess = () => {
    ConversationInfoRequest({
      conversationID: conversationsetup.conversationid,
      type: conversationsetup.type,
    })
      .then((response: any) => {
        if (response) {
          setconversationinfo(response.data);
        }
      })
      .catch((err) => {
        console.log(err);
      });
  };

  const InputFocusInit = () => {
    if (inputMessageRef) {
      if (inputMessageRef.current) {
        if (!isLoading) {
          inputMessageRef.current.focus();
        }
      }
    }
  };

  const setisReplyingTrigger = (data: any) => {
    setisReplying(data);
    InputFocusInit();
  };

  useEffect(() => {
    InputFocusInit();
  }, [conversationIdentityKey, inputMessageRef, isLoading]);

  useEffect(() => {
    ConversationInfoProcess();
  }, [conversationIdentityKey]);

  useEffect(() => {
    let currentView = false;
    if (divcontentRef) {
      if (divcontentRef.current) {
        divcontentRef.current.onscroll = () => {
          if (divlazyloaderRef && divlazyloaderRef.current) {
            const top = divlazyloaderRef.current.getBoundingClientRect().top;
            const isVisible = top > 0 ? true : false;
            if (currentView != isVisible) {
              currentView = isVisible;
              if (currentView) {
                setrange(20);
                setpage((prev) => prev + 1);
              }
            }
          }
        };
      }
    }
    // Following new messages is useThreadScroll's layout effect now.
  }, [
    conversationIdentityKey,
    messageslist,
    divcontentRef,
    divlazyloaderRef,
    isLoading,
    conversationList,
    pendingmessageslist,
  ]);

  const addPendingMessage = (pendingLoad: any) => {
    dispatch({
      type: SET_PENDING_MESSAGES_LIST,
      payload: {
        pendingmessageslist: [...pendingmessageslist, pendingLoad],
      },
    });
  };

  const addMultiplePendingMessage = (pendingArrayLoad: any) => {
    dispatch({
      type: SET_PENDING_MESSAGES_LIST,
      payload: {
        pendingmessageslist: [...pendingmessageslist, ...pendingArrayLoad],
      },
    });
  };

  const sendMessageProcess = () => {
    const pendingID = `${authentication.user.userID}_${
      conversationsetup.conversationid
    }_${pendingmessageslist.length + 1}_${makeid(10)}`;
    if (checkIfValid([messageValue])) {
      if (conversationsetup.type == "single") {
        addPendingMessage({
          conversationID: conversationsetup.conversationid,
          pendingID: pendingID,
          content: messageValue,
          type: "text",
        });
        SendMessageRequest({
          conversationID: conversationsetup.conversationid,
          pendingID: pendingID,
          receivers: conversationinfo?.users.map((mp: any) => mp._id),
          content: messageValue,
          isReply: isReplying.isReply,
          replyingTo: isReplying.replyingTo,
          messageType: "text",
          conversationType: conversationType,
        });
      } else {
        addPendingMessage({
          conversationID: conversationsetup.conversationid,
          pendingID: pendingID,
          content: messageValue,
          type: "text",
        });
        SendMessageRequest({
          conversationID: conversationsetup.conversationid,
          pendingID: pendingID,
          receivers: conversationinfo?.users.map((mp: any) => mp._id),
          content: messageValue,
          isReply: isReplying.isReply,
          replyingTo: isReplying.replyingTo,
          messageType: "text",
          conversationType: conversationType,
        });
      }
    }

    if (imgList.length > 0 || nonImgList.length > 0) {
      const combinedFiles = [...imgList, ...nonImgList];
      const pendingArrImages = combinedFiles.map((mp: any, i: number) => ({
        conversationID: conversationsetup.conversationid,
        pendingID: `${pendingID}_${i}`,
        reference: mp.base,
        referenceMediaType: mp.type,
        type: mp.type,
        name: mp.name,
      }));

      addMultiplePendingMessage([
        ...pendingArrImages.map((mp) => ({
          ...mp,
          content: mp.reference,
          reference: null,
        })),
      ]);
      SendFilesRequest({
        conversationID: conversationsetup.conversationid,
        isReply: isReplying.isReply,
        replyingTo: isReplying.replyingTo,
        conversationType: conversationType,
        files: combinedFiles.map((mp: any, i: number) => ({
          file: mp.file,
          pendingID: `${pendingID}_${i}`,
        })),
      });

      setimgList([]);
      setnonImgList([]);
    }

    setmessageValue("");
    linkPreview.dismiss();
    setisReplying({
      isReply: false,
      replyingTo: "",
    });
    closeMentionSuggestions();
  };

  useEffect(() => {
    setisLoading(true);
    setconversationList([]);
    setconversationinfo(null);
    setpage(1);
    thread.reset();
    dispatch({
      type: SET_PENDING_MESSAGES_LIST,
      payload: {
        pendingmessageslist: [],
      },
    });
  }, [conversationIdentityKey]);

  const [unreadmessages, setunreadmessages] = useState<string[]>([]);

  useEffect(() => {
    if (!conversationinfo?.users?.length || unreadmessages.length === 0) {
      return;
    }

    const timerId = setTimeout(() => {
      SeenMessageRequest({
        conversationID: conversationsetup.conversationid,
        range: range,
        receivers: conversationinfo?.users.map((mp) => mp._id),
        messageIDs: unreadmessages,
      })
        .then((response) => {
          setunreadmessages((prev) =>
            prev.filter((flt) => !response.seen.includes(flt)),
          );
        })
        .catch((err) => {
          console.log(err);
        });
    }, 500);

    return () => {
      clearTimeout(timerId);
    };
  }, [
    range,
    conversationIdentityKey,
    conversationinfo,
    incrementer,
    unreadmessages,
  ]);

  useEffect(() => {
    InitConversationRequest(
      {
        conversationID: conversationsetup.conversationid,
        range: range,
        page: page,
        receivers: conversationinfo?.users.map((mp: any) => mp._id),
      },
      setconversationList,
      settotalMessages,
      setisLoading,
      scrollBottom,
      () => {
        const isGroup = conversationsetup.type === "group";
        const isChannel = isServerConversation
          ? conversationsetup.groupdetails.serverID
            ? true
            : false
          : false;

        if (isGroup) {
          dispatch({
            type: SET_CONVERSATION_SETUP,
            payload: {
              conversationsetup: conversationsetupstate,
            },
          });

          return;
        }

        if (isChannel) {
          navigate(
            urllocation.pathname
              .split("/")
              .slice(0, urllocation.pathname.split("/").length - 1)
              .join("/"),
          );

          return;
        }
      },
    );
  }, [page, conversationIdentityKey, range, urllocation.pathname]);

  const GetConversation = useCallback(() => {
    setincrementer((prev) => prev + 1);
    // console.log("reload");
    InitConversationRequest(
      {
        conversationID: conversationsetup.conversationid,
        range: range * page,
        page: 1,
        receivers: conversationinfo?.users.map((mp: any) => mp._id),
      },
      setconversationList,
      settotalMessages,
      setisLoading,
      scrollBottom,
      () => {
        const isGroup = conversationsetup.type === "group";
        const isChannel = isServerConversation
          ? conversationsetup.groupdetails.serverID
            ? true
            : false
          : false;
        if (isGroup) {
          dispatch({
            type: SET_CONVERSATION_SETUP,
            payload: {
              conversationsetup: conversationsetupstate,
            },
          });

          return;
        }

        if (isChannel) {
          navigate(
            urllocation.pathname
              .split("/")
              .slice(0, urllocation.pathname.split("/").length - 1)
              .join("/"),
          );

          return;
        }
      },
    );
  }, [
    conversationIdentityKey,
    conversationinfo,
    dispatch,
    navigate,
    page,
    range,
    urllocation.pathname,
  ]);

  useEffect(() => {
    if (!conversationsetup.conversationid) return;

    const eventName = conversationsetup.conversationid;
    const handler = (event: CustomEvent) => {
      const data = event.detail.data;
      switch (event.detail.event) {
        case "reload":
          GetConversation();
          break;
        case "reload_deleted_message":
          setconversationList((prev) => {
            const deletedMessage = prev.filter(
              (flt) => flt.messageID === data.message.deletedMessageID,
            );

            const messagesWithoutDeleted = prev.filter(
              (flt) => flt.messageID !== data.message.deletedMessageID,
            );

            if (deletedMessage.length > 0) {
              const newDeletedMessageVersion = {
                ...deletedMessage[0],
                isDeleted: true,
              };

              const combinedList = [
                ...messagesWithoutDeleted,
                newDeletedMessageVersion,
              ];
              const uniqueById = combinedList.filter(
                (obj, index, self) =>
                  index === self.findIndex((t) => t._id === obj._id),
              );
              const sortedPostsDesc = uniqueById.sort(compareMessagesDesc);
              return sortedPostsDesc;
            }

            return prev;
          });
          break;
        case "removed_user_notif":
          if (data.result.type === "group") {
            // dispatch({
            //   type: SET_CONVERSATION_SETUP,
            //   payload: {
            //     conversationsetup: conversationsetupstate,
            //   },
            // });
            navigate("/messages");

            return;
          }

          if (data.result.type === "channel") {
            navigate(
              urllocation.pathname
                .split("/")
                .slice(0, urllocation.pathname.split("/").length - 1)
                .join("/"),
            );

            return;
          }
          break;
        default:
          break;
      }
    };

    document.addEventListener(eventName, handler as EventListener);

    return () => {
      document.removeEventListener(eventName, handler as EventListener);
    };
  }, [
    conversationIdentityKey,
    urllocation.pathname,
    GetConversation,
    dispatch,
    navigate,
  ]);


  const addFilesToComposer = (files: File[]) => {
    const oversized = files.some((file) => file.size > limitFor("message").maxBytes);
    if (oversized) {
      dispatch({
        type: SET_MUTATE_ALERTS,
        payload: {
          alerts: {
            type: "warning",
            content: `Cannot upload files greater than ${limitFor("message").label}`,
          },
        },
      });
    }

    files
      .filter((file) => file.size <= limitFor("message").maxBytes)
      .forEach((file) => {
        const entry = {
          id: `${Date.now()}_${makeid(6)}`,
          name: file.name,
          base: URL.createObjectURL(file),
          type: file.type.includes("image") ? "image" : file.type,
          file,
        };

        if (file.type.includes("image")) {
          setimgList((prev: any) => [...prev, entry]);
        } else {
          setnonImgList((prev: any) => [...prev, entry]);
        }
      });
  };

  const sendImageProcess = async () => {
    const files = await pickFiles({ accept: "image/*" });
    addFilesToComposer(files);
  };

  const sendNonImageFilesProcess = async () => {
    const files = await pickFiles({});
    addFilesToComposer(files);
  };

  const { isDragging: isDraggingFiles, dragHandlers: composerDragHandlers } =
    useDragAndDrop({
      onFiles: addFilesToComposer,
      disabled: isConversationDisabled,
    });

  const linkPreview = useLinkPreview({
    text: messageValue,
    enabled: !isConversationDisabled,
  });

  const removeSelectedPreview = (prevID: any) => {
    const removed = imgList.find((flt) => flt.id == prevID);
    if (removed?.base) URL.revokeObjectURL(removed.base);
    setimgList(imgList.filter((flt) => flt.id != prevID));
  };

  const removeSelectedPreviewNonImg = (prevID: any) => {
    const removed = nonImgList.find((flt) => flt.id == prevID);
    if (removed?.base) URL.revokeObjectURL(removed.base);
    setnonImgList(nonImgList.filter((flt) => flt.id != prevID));
  };

  const messageTypeChecker: any = {
    video: "a video",
    audio: "an audio",
    image: "a photo",
    any: "a file",
  };

  //   console.log(conversationsetup)

  const initializeCall = (type: string) => {
    const conversationID = conversationsetup.conversationid;
    const callRecipients =
      conversationsetup.type == "single"
        ? [conversationsetup.userdetails._id]
        : conversationinfo?.users
            ?.map((mp: any) => mp._id)
            .filter((flt: any) => flt != authentication.user.userID) ||
          conversationsetup.groupdetails?.receivers?.filter(
            (flt: any) => flt != authentication.user.userID,
          ) ||
          [];

    if (getChannelPreviewParticipants(conversationID).length > 0) {
      dispatch({
        type: CHECK_AND_ADD_NEW_CALL_LIST_WINDOW,
        payload: {
          callmetadata: {
            ...conversationsetup,
            conversationID,
            type,
            isGroup: conversationsetup.type !== "single",
            conversationType: conversationsetup.type,
            callType: type,
            caller: {
              name: getChannelPreviewParticipants(conversationID)[0].userID,
              userID: getChannelPreviewParticipants(conversationID)[0].userID,
            },
            recepients: callRecipients,
            instance: getChannelPreviewParticipants(conversationID)[0].instance,
          },
        },
      });
      return;
    }

    // A switched-to page calls as the page: its name is what the callee's
    // ring and call screen show.
    const activeEntity = authentication.active_entity_context;
    const callerName =
      activeEntity?.is_switched && activeEntity.name
        ? activeEntity.name
        : authentication.user.fullName.firstName;
    // And the page's picture - the callee's ring screen, the incoming-call push
    // and the missed call all show whatever this says.
    const callerImage = activeEntity?.is_switched
      ? activeEntity.profile || "none"
      : authentication.user.profile || "none";
    const caller = {
      name: callerName,
      userID: authentication.user.userID,
    };
    const callKey = `${conversationID}-${type}`;
    const hasPendingAlert =
      pendingcallalerts.filter(
        (fltcall: any) => fltcall.callID == conversationID,
      ).length > 0;
    const hasOpenCallWindow =
      callslist.filter((onc: any) => onc.conversationID == conversationID)
        .length > 0;

    if (
      !hasPendingAlert &&
      !hasOpenCallWindow &&
      !callRequestInFlightRef.current.has(callKey)
    ) {
      callRequestInFlightRef.current.add(callKey);
      CallRequest({
        callType: type,
        callDisplayName:
          conversationsetup.type == "single"
            ? `${callerName}`
            : `${conversationsetup.groupdetails.groupName}`,
        conversationType: conversationsetup.type,
        conversationID,
        caller,
        recepients: callRecipients,
        // The CALLER's own picture - see the same fix in ConversationV2.tsx.
        // userdetails.profile is the person being rung, so their alert showed
        // them their own face under our name.
        displayImage:
          conversationsetup.type == "single"
            ? callerImage
            : conversationsetup.groupdetails?.profile &&
                !["none", "N/A"].includes(conversationsetup.groupdetails.profile)
              ? conversationsetup.groupdetails.profile
              : "none",
      }).finally(() => {
        callRequestInFlightRef.current.delete(callKey);
      });
    }

    dispatch({
      type: CHECK_AND_ADD_NEW_CALL_LIST_WINDOW,
      payload: {
        callmetadata: {
          ...conversationsetup,
          conversationID,
          type,
          isGroup: conversationsetup.type !== "single",
          conversationType: conversationsetup.type,
          callType: type,
          caller,
          recepients: callRecipients,
          instance: null,
        },
      },
    });
  };

  const UpdateChatHistoryProcess = (action: string) => {
    settoggleMenu(false);
    UpdateChatHistoryRequest({
      conversationID: conversationsetup.conversationid,
      action,
    })
      .then(() => {
        if (isMinimized) {
          dispatch({
            type: CLOSE_MINIMIZED_CONVERSATION,
            payload: {
              conversationID: conversationsetup.conversationid,
            },
          });
        } else {
          dispatch({
            type: SET_CONVERSATION_SETUP,
            payload: {
              conversationsetup: conversationsetupstate,
            },
          });
        }

        if (action !== "unarchive") {
          dispatch({
            type: REMOVE_CONVERSATION,
            payload: {
              conversationID: conversationsetup.conversationid,
            },
          });
        } else {
          InitConversationListRequest(1, 20).then((response) => {
            dispatch({
              type: SET_PREVIEW_PARTICIPANTS_BULK,
              payload: {
                participants: response.conversationslist
                  .map((mp: any) => mp.voice_participants)
                  .flat(),
              },
            });
            dispatch({
              type: SET_MESSAGES_LIST_OVERRIDE,
              payload: {
                messageslist: response.items,
              },
            });
            setisLoading(false);
          });
        }
      })
      .catch((err) => {
        console.log(err);
      });
  };

  const goBackToConversationList = () => {
    dispatch({
      type: SET_CONVERSATION_SETUP,
      payload: {
        conversationsetup: conversationsetupstate,
      },
    });

    if (isServerConversation && conversationsetup.groupdetails?.serverID) {
      navigate(`/servers/${conversationsetup.groupdetails.serverID}`);
    }
  };

  // See the note on the composer strip below: derived once instead of being
  // re-filtered at each use, and reached with `?.` so a reply to a message that
  // has been paged out of `conversationList` renders an empty strip rather than
  // throwing.
  const replyingToMessage = isReplying.isReply
    ? conversationList.find(
        (flt: any) => flt.messageID == isReplying.replyingTo,
      )
    : undefined;
  const replyingToOwnMessage =
    replyingToMessage?.sender === authentication.user.userID;

  return (
    <motion.div
      animate={{
        display:
          pathnamelistener.includes("messages") ||
          isServerConversation ||
          conversationType === "conference"
            ? "flex"
            : screensizelistener.W <= 900
              ? "none"
              : "flex",
        maxWidth: isMinimized
          ? "100%"
          : pathnamelistener.includes("messages") ||
              isServerConversation ||
              conversationType === "conference"
            ? "100%"
            : screensizelistener.W <= 900
              ? "350px"
              : "350px",
        paddingTop: isMinimized
          ? "0px"
          : pathnamelistener.includes("messages") ||
              isServerConversation ||
              conversationType === "conference"
            ? isServerConversation || conversationType === "conference"
              ? "0px"
              : "0px"
            : screensizelistener.W <= 900
              ? "20px"
              : "20px",
      }}
      id="div_conversation"
      className={
        isMinimized
          ? "cl-conversation-window cl-conversation-window--minimized"
          : "cl-conversation-window"
      }
    >
      <motion.div
        initial={{
          paddingRight: isMinimized
            ? "0px"
            : pathnamelistener.includes("messages") ||
                isServerConversation ||
                conversationType === "conference"
              ? "0px"
              : screensizelistener.W <= 900
                ? "20px"
                : "20px",
          paddingBottom: isMinimized
            ? "0px"
            : pathnamelistener.includes("messages") ||
                isServerConversation ||
                conversationType === "conference"
              ? "0px"
              : screensizelistener.W <= 900
                ? "10px"
                : "10px",
          width: isMinimized
            ? "calc(100% - 0px)"
            : pathnamelistener.includes("messages") ||
                isServerConversation ||
                conversationType === "conference"
              ? "calc(100% - 0px)"
              : screensizelistener.W <= 900
                ? "calc(100% - 20px)"
                : "calc(100% - 20px)",
          height: isMinimized
            ? "calc(100% - 0px)"
            : pathnamelistener.includes("messages") ||
                isServerConversation ||
                conversationType === "conference"
              ? "calc(100% - 0px)"
              : screensizelistener.W <= 900
                ? "calc(100% - 10px)"
                : "calc(100% - 10px)",
        }}
        animate={{
          paddingRight: isMinimized
            ? "0px"
            : pathnamelistener.includes("messages") ||
                isServerConversation ||
                conversationType === "conference"
              ? "0px"
              : screensizelistener.W <= 900
                ? "20px"
                : "20px",
          paddingBottom: isMinimized
            ? "0px"
            : pathnamelistener.includes("messages") ||
                isServerConversation ||
                conversationType === "conference"
              ? "0px"
              : screensizelistener.W <= 900
                ? "10px"
                : "10px",
          width: isMinimized
            ? "calc(100% - 0px)"
            : pathnamelistener.includes("messages") ||
                isServerConversation ||
                conversationType === "conference"
              ? "calc(100% - 0px)"
              : screensizelistener.W <= 900
                ? "calc(100% - 20px)"
                : "calc(100% - 20px)",
          height: isMinimized
            ? "calc(100% - 0px)"
            : pathnamelistener.includes("messages") ||
                isServerConversation ||
                conversationType === "conference"
              ? "calc(100% - 0px)"
              : screensizelistener.W <= 900
                ? "calc(100% - 10px)"
                : "calc(100% - 10px)",
        }}
        id="div_conversation_container"
      >
        <motion.div
          initial={{
            height: "0px",
            paddingBottom: "0px",
            paddingTop: "0px",
            borderRadius: isMinimized
              ? "18px"
              : pathnamelistener.includes("messages") ||
                  conversationType === "conference"
                ? "0px"
                : screensizelistener.W <= 900
                  ? "10px"
                  : "10px",
            border:
              isServerConversation || conversationType === "conference"
                ? "none"
                : "solid 1px rgb(210, 210, 210)",
          }}
          animate={{
            height: "calc(100% - 0px)",
            paddingBottom: "0px",
            paddingTop: "5px",
            borderRadius: isMinimized
              ? "18px"
              : pathnamelistener.includes("messages") ||
                  conversationType === "conference"
                ? "0px"
                : screensizelistener.W <= 900
                  ? "10px"
                  : "10px",
          }}
          id="div_conversation_content_handler"
          className={`tw-border-[0px] tw-relative ${
            isMinimized &&
            "cl-conversation-window-shell tw-shadow-md tw-border-[1px] tw-border-[#dedede]"
          }`}
          {...composerDragHandlers}
        >
          {isDraggingFiles && (
            <div
              className="tw-absolute tw-inset-0 tw-z-50 tw-flex tw-items-center tw-justify-center tw-pointer-events-none"
              style={{
                background: "rgba(0,0,0,0.35)",
                border: "2px dashed var(--text-2, #fff)",
                borderRadius: "inherit",
              }}
            >
              <span className="tw-text-white cl-text-body tw-font-medium">
                Drop files to attach
              </span>
            </div>
          )}
          <motion.div
            initial={{
              paddingLeft:
                isServerConversation || conversationType === "conference"
                  ? screensizelistener.W <= 900
                    ? "0px"
                    : "10px"
                  : "10px",
            }}
            animate={{
              paddingLeft:
                isServerConversation || conversationType === "conference"
                  ? screensizelistener.W <= 900
                    ? "0px"
                    : "10px"
                  : "10px",
            }}
            id="div_conversation_header"
            className="cl-conversation-header-shell"
          >
            <div id="div_conversation_user">
              {screensizelistener.W <= 900 && (
                <button
                  type="button"
                  aria-label="Back to messages list"
                  onClick={() => {
                    if (typeof setIsChatOpen === "function") {
                      setIsChatOpen(false);
                      return;
                    }
                    goBackToConversationList();
                  }}
                  id="div_img_cncts_container"
                  className="tw-border-none tw-bg-transparent tw-cursor-pointer tw-p-0"
                >
                  <div id="div_img_server_back_container_cncts">
                    <IoArrowBack
                      style={{ fontSize: conversationHeaderIconSize }}
                    />
                  </div>
                </button>
              )}
              {!isServerConversation && conversationType !== "conference" && (
                <div id="div_img_cncts_container">
                  <div id="div_img_search_profiles_container_cncts">
                    {conversationsetup.type == "single" ? (
                      <Avatar
                        id={conversationsetup.userdetails._id}
                        // Whatever `userdetails._id` holds in this older
                        // payload, it is the same key this header's own
                        // "Active Now" label filters `activeuserslist` by a few
                        // lines below, so the dot and the label now agree. That
                        // is the most this component can promise: unlike the v2
                        // payload it carries no separate `entity_id` to prefer.
                        entityId={conversationsetup.userdetails._id}
                        name={`${conversationsetup.userdetails.fullname.firstName} ${conversationsetup.userdetails.fullname.lastName}`}
                        src={
                          conversationsetup.userdetails.profile == "none"
                            ? undefined
                            : conversationsetup.userdetails.profile
                        }
                        size={screensizelistener.W <= 799 ? 42 : 48}
                      />
                    ) : (
                      <CachedImage
                        src={
                          conversationsetup.groupdetails &&
                          conversationsetup.groupdetails?.profile &&
                          conversationsetup.groupdetails?.profile !== "N/A"
                            ? conversationsetup.groupdetails?.profile
                            : GroupChatIcon
                        }
                        id={
                          conversationsetup.groupdetails &&
                          conversationsetup.groupdetails?.profile &&
                          conversationsetup.groupdetails?.profile !== "N/A"
                            ? "img_actual_profile_main"
                            : ""
                        }
                        className={
                          conversationsetup.groupdetails &&
                          conversationsetup.groupdetails?.profile &&
                          conversationsetup.groupdetails?.profile !== "N/A"
                            ? ""
                            : "img_gc_profiles_ntfs"
                        }
                      />
                    )}
                  </div>
                  {isUserOnline(
                    activeuserslist,
                    conversationsetup.userdetails._id,
                  ) && <div className="div_online_indicator" />}
                </div>
              )}
              <div id="div_conversation_user_name">
                {conversationsetup.type == "single" ? (
                  <span
                    className="span_userdetails_name tw-cursor-pointer tw-border-solid tw-border-transparent tw-border-[0px] tw-border-b-[1px] hover:tw-border-[#808080]"
                    onClick={() => {
                      navigate(`/${conversationsetup.userdetails.userID}`);
                    }}
                  >
                    {conversationsetup.userdetails.fullname.firstName}
                    {conversationsetup.userdetails.fullname.middleName == "N/A"
                      ? ""
                      : ` ${conversationsetup.userdetails.fullname.middleName}`}{" "}
                    {conversationsetup.userdetails.fullname.lastName}
                  </span>
                ) : (
                  <span className="span_userdetails_name tw-flex tw-items-center tw-gap-[3px]">
                    {isServerConversation &&
                      (conversationsetup.groupdetails.privacy ? (
                        <FaLock style={{ fontSize: "12px" }} />
                      ) : (
                        <FaHashtag />
                      ))}{" "}
                    {conversationsetup.groupdetails.groupName}
                  </span>
                )}
                {conversationType !== "conference" &&
                  (conversationsetup.type == "single" ? (
                    activeusersmapper.includes(
                      conversationsetup.userdetails._id,
                    ) ? (
                      activeuserSpecific[0].sessiondate ? (
                        activeuserSpecific[0].sessionStatus ? (
                          <span className="span_userdetails_name">
                            Active Now
                          </span>
                        ) : activeuserSpecific[0].sessiondate.time ? (
                          <span className="span_userdetails_name">
                            {activeuserSpecific[0].sessiondate.time}{" "}
                            {activeuserSpecific[0].sessiondate.date}
                          </span>
                        ) : (
                          <span className="span_userdetails_name">
                            {timeSince(activeuserSpecific[0].sessiondate.date)}
                          </span>
                        )
                      ) : (
                        <span className="span_userdetails_name">
                          Recently Active
                        </span>
                      )
                    ) : (
                      <span className="span_userdetails_name">
                        Recently Active
                      </span>
                    )
                  ) : (
                    <span className="span_userdetails_name">
                      Members are active
                    </span>
                  ))}
              </div>
            </div>
            <div id="div_conversation_header_navigations">
              {toggleConversationInfoModal && conversationinfo && (
                <ConversationInfoModal
                  conversationinfo={conversationinfo}
                  conversationID={conversationsetup.conversationid}
                  conversationType={conversationsetup.type}
                  onclose={settoggleConversationInfoModal}
                />
              )}
              {isMinimized && (
                <>
                  <motion.button
                    whileHover={{
                      backgroundColor: "var(--surface-hover)",
                    }}
                    className="btn_conversation_header_navigation cl-conversation-window-action cl-conversation-window-action--info"
                    disabled={conversationinfo ? false : true}
                    onClick={() => {
                      settoggleConversationInfoModal(
                        !toggleConversationInfoModal,
                      );
                    }}
                  >
                    <BiSolidInfoCircle
                      style={{ fontSize: conversationHeaderActionIconSize }}
                    />
                  </motion.button>
                  <motion.button
                    whileHover={{
                      backgroundColor: "var(--surface-hover)",
                    }}
                    className="btn_conversation_header_navigation cl-conversation-window-action cl-conversation-window-action--close"
                    disabled={conversationinfo ? false : true}
                    onClick={() => {
                      dispatch({
                        type: CLOSE_MINIMIZED_CONVERSATION,
                        payload: {
                          conversationID: conversationsetup.conversationid,
                        },
                      });
                    }}
                  >
                    <IoMdClose
                      style={{ fontSize: conversationCloseIconSize }}
                    />
                  </motion.button>
                </>
              )}
              {!isMinimized && (
                <>
                  {!isServerConversation &&
                    conversationType !== "conference" && (
                      <motion.button
                        // disabled={true}
                        disabled={
                          pendingcallalerts.filter(
                            (fltcall: any) =>
                              fltcall.callID ==
                              conversationsetup.conversationid,
                          ).length > 0
                            ? true
                            : false
                        }
                        onClick={() => {
                          // initMediaDevices("audio");
                          initializeCall("audio");
                        }}
                        className="btn_conversation_header_navigation"
                      >
                        <BiSolidPhoneCall
                          style={{
                            fontSize: conversationHeaderPrimaryIconSize,
                            color: "#4994ec",
                          }}
                        />
                      </motion.button>
                    )}
                  {!isServerConversation &&
                    conversationType !== "conference" && (
                      <motion.button
                        // disabled={true}
                        disabled={
                          pendingcallalerts.filter(
                            (fltcall: any) =>
                              fltcall.callID ==
                              conversationsetup.conversationid,
                          ).length > 0
                            ? true
                            : false
                        }
                        onClick={() => {
                          // initMediaDevices("video");
                          initializeCall("video");
                        }}
                        className="btn_conversation_header_navigation"
                      >
                        <FcVideoCall
                          style={{
                            fontSize: conversationHeaderPrimaryIconSize,
                          }}
                        />
                      </motion.button>
                    )}
                  <div className="tw-relative">
                    {conversationType !== "conference" ? (
                      <motion.button
                        className={`btn_conversation_header_navigation ${
                          isServerConversation
                            ? "cl-conversation-header-action--server"
                            : ""
                        }`}
                        disabled={conversationinfo ? false : true}
                        onClick={() => {
                          settoggleMenu(!toggleMenu);
                        }}
                        // onBlur={() => {
                        //   settoggleMenu(false);
                        // }}
                      >
                        <BiSolidInfoCircle
                          style={{
                            fontSize: conversationMenuIconSize,
                            color: isServerConversation
                              ? "var(--gold)"
                              : theme.primary,
                          }}
                        />
                      </motion.button>
                    ) : (
                      <motion.button
                        className={`btn_conversation_header_navigation ${
                          isServerConversation
                            ? "cl-conversation-header-action--server"
                            : ""
                        }`}
                        disabled={conversationinfo ? false : true}
                        onClick={() => {
                          if (setIsChatOpen) {
                            setIsChatOpen(false);
                          }
                        }}
                        // onBlur={() => {
                        //   settoggleMenu(false);
                        // }}
                      >
                        <IoMdClose
                          style={{
                            fontSize: conversationMenuIconSize,
                            color: isServerConversation
                              ? "var(--gold)"
                              : theme.primary,
                          }}
                        />
                      </motion.button>
                    )}
                    <motion.div
                      initial={{
                        scale: 0,
                      }}
                      animate={{
                        scale: toggleMenu ? 1 : 0,
                      }}
                      className={`cl-conversation-menu tw-flex-col tw-absolute tw-top-[30px] tw-min-w-[80px] tw-right-0 tw-rounded-md tw-p-[5px] tw-shadow-md tw-z-50 ${
                        isServerConversation
                          ? "cl-conversation-menu--server"
                          : ""
                      }`}
                    >
                      <motion.button
                        className={`cl-conversation-menu-action cl-conversation-menu-action--accent tw-flex tw-border-none tw-gap-[5px] tw-p-[5px] tw-items-center tw-w-auto tw-min-w-full tw-rounded-[4px] tw-cursor-pointer ${
                          isServerConversation
                            ? "cl-conversation-menu-action--server"
                            : ""
                        }`}
                        disabled={conversationinfo ? false : true}
                        onClick={() => {
                          settoggleConversationInfoModal(
                            !toggleConversationInfoModal,
                          );
                          settoggleMenu(false);
                        }}
                      >
                        <BiSolidInfoCircle
                          style={{ fontSize: conversationMenuIconSize }}
                        />
                        <span className="cl-text-meta tw-font-Inter">
                          Info
                        </span>
                      </motion.button>
                      {conversationinfo?.type !== "single" &&
                        (conversationinfo?.is_admin || hasRoleManagementCapabilities(conversationinfo?.capabilities)) && (
                          <motion.button
                            className={`cl-conversation-menu-action cl-conversation-menu-action--accent tw-flex tw-border-none tw-gap-[5px] tw-p-[5px] tw-items-center tw-w-auto tw-min-w-full tw-rounded-[4px] tw-cursor-pointer ${
                              isServerConversation
                                ? "cl-conversation-menu-action--server"
                                : ""
                            }`}
                            disabled={conversationinfo ? false : true}
                            onClick={() => {
                              navigate(
                                `/realms/${conversationinfo?.contactID}`,
                              );
                            }}
                          >
                            <IoMdSettings
                              style={{ fontSize: conversationMenuIconSize }}
                            />
                            <span className="cl-text-meta tw-font-Inter">
                              Manage
                            </span>
                          </motion.button>
                        )}
                      {!isMinimized &&
                        !(screensizelistener.W <= 900) &&
                        !isServerConversation &&
                        conversationType !== "conference" && (
                          <motion.button
                            className="cl-conversation-menu-action cl-conversation-menu-action--accent tw-flex tw-border-none tw-gap-[5px] tw-p-[5px] tw-items-center tw-w-auto tw-min-w-full tw-rounded-[4px] tw-cursor-pointer"
                            disabled={conversationinfo ? false : true}
                            onClick={() => {
                              dispatch({
                                type: SET_MINIMIZED_CONVERSATION,
                                payload: {
                                  conversation: conversationsetup,
                                },
                              });
                              dispatch({
                                type: SET_CONVERSATION_SETUP,
                                payload: {
                                  conversationsetup: conversationsetupstate,
                                },
                              });
                              settoggleMenu(false);
                            }}
                          >
                            <BiWindows
                              style={{ fontSize: conversationMenuIconSize }}
                            />
                            <span className="cl-text-meta tw-font-Inter">
                              Minimize
                            </span>
                          </motion.button>
                        )}
                      {conversationinfo &&
                      conversationinfo.chatHistory &&
                      conversationinfo.chatHistory.isArchived
                        ? !isServerConversation &&
                          conversationType !== "conference" && (
                            <motion.button
                              className="cl-conversation-menu-action cl-conversation-menu-action--accent tw-flex tw-border-none tw-gap-[5px] tw-p-[5px] tw-items-center tw-w-auto tw-min-w-full tw-rounded-[4px] tw-cursor-pointer"
                              disabled={conversationinfo ? false : true}
                              onClick={() => {
                                UpdateChatHistoryProcess("unarchive");
                              }}
                            >
                              <RiInboxUnarchiveFill
                                style={{ fontSize: conversationMenuIconSize }}
                              />
                              <span className="cl-text-meta tw-font-Inter">
                                Unarchive
                              </span>
                            </motion.button>
                          )
                        : !isServerConversation &&
                          conversationType !== "conference" && (
                            <motion.button
                              className="cl-conversation-menu-action cl-conversation-menu-action--accent tw-flex tw-border-none tw-gap-[5px] tw-p-[5px] tw-items-center tw-w-auto tw-min-w-full tw-rounded-[4px] tw-cursor-pointer"
                              disabled={conversationinfo ? false : true}
                              onClick={() => {
                                UpdateChatHistoryProcess("archive");
                              }}
                            >
                              <RiInboxArchiveFill
                                style={{ fontSize: conversationMenuIconSize }}
                              />
                              <span className="cl-text-meta tw-font-Inter">
                                Archive
                              </span>
                            </motion.button>
                          )}
                      {isServerConversation && (
                        <TabAudioVisualizerControl
                          iconSize={conversationMenuIconSize}
                        />
                      )}
                      {isServerConversation && (
                        <motion.button
                          className="cl-conversation-menu-action cl-conversation-menu-action--accent cl-conversation-menu-action--server tw-flex tw-border-none tw-gap-[5px] tw-p-[5px] tw-items-center tw-w-auto tw-min-w-full tw-rounded-[4px] tw-cursor-pointer"
                          disabled={conversationinfo ? false : true}
                          onClick={() => {
                            cycleVisualizerStyle();
                          }}
                        >
                          <MdGraphicEq
                            style={{ fontSize: conversationMenuIconSize }}
                          />
                          <span className="cl-text-meta tw-font-Inter tw-capitalize">
                            Visualizer: {visualizerStyle}
                          </span>
                        </motion.button>
                      )}
                      {!isServerConversation &&
                        conversationType !== "conference" && (
                          <motion.button
                            className="cl-conversation-menu-action cl-conversation-menu-action--danger tw-flex tw-border-none tw-gap-[5px] tw-p-[5px] tw-items-center tw-w-auto tw-min-w-full tw-rounded-[4px] tw-cursor-pointer"
                            disabled={conversationinfo ? false : true}
                            onClick={() => {
                              UpdateChatHistoryProcess("clear");
                            }}
                          >
                            <MdDelete
                              style={{ fontSize: conversationMenuIconSize }}
                            />
                            <span className="cl-text-meta tw-font-Inter">
                              Delete
                            </span>
                          </motion.button>
                        )}
                      {isMinimized && (
                        <motion.button
                          className="cl-conversation-menu-action cl-conversation-menu-action--danger tw-flex tw-border-none tw-gap-[5px] tw-p-[5px] tw-items-center tw-w-auto tw-min-w-full tw-rounded-[4px] tw-cursor-pointer"
                          disabled={conversationinfo ? false : true}
                          onClick={() => {
                            dispatch({
                              type: CLOSE_MINIMIZED_CONVERSATION,
                              payload: {
                                conversationID:
                                  conversationsetup.conversationid,
                              },
                            });
                            settoggleMenu(false);
                          }}
                        >
                          <IoMdClose
                            style={{ fontSize: conversationMenuIconSize }}
                          />
                          <span className="cl-text-meta tw-font-Inter">
                            Close
                          </span>
                        </motion.button>
                      )}
                    </motion.div>
                  </div>
                </>
              )}
            </div>
          </motion.div>
          <div
            id="div_conversation_body"
            style={{
              position: "relative",
              flex: 1,
              minHeight: 0,
              display: "flex",
              width: "100%",
              zIndex: 0,
            }}
          >
          {isLoading ? (
            <div id="div_conversation_content_loader">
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
                  style={{ fontSize: conversationLoadingIconSize }}
                />
              </motion.div>
            </div>
          ) : (
            <div
              id="div_conversation_content"
              ref={divcontentRef}
              onScroll={thread.onScroll}
            >
              {/* The thread's bottom edge. FIRST child, so column-reverse
                  draws it under everything. */}
              <section
                ref={thread.anchorRef}
                className="cl-thread-bottom-anchor"
                aria-hidden="true"
              />
              {isServerConversation && <TabAudioVisualizerCanvas />}
              {filteredistypinglist.length > 0 && <IsTypingLoader />}
              {pendingmessageslist
                .filter(
                  (flt: any) =>
                    flt.conversationID == conversationsetup.conversationid &&
                    !flt.status &&
                    !conversationList
                      .map((mp) => mp.pendingID)
                      .includes(flt.pendingID),
                )
                .map((cnvs: any, i: number) => {
                  if (cnvs.type == "text") {
                    return (
                      <motion.div
                        key={i}
                        className="div_messages_result tw-items-center"
                      >
                        <motion.div
                          initial={{
                            marginLeft: "auto",
                            alignItems: "flex-end",
                          }}
                          animate={{
                            marginLeft: "auto",
                            alignItems: "flex-end",
                          }}
                          className="tw-flex tw-flex-col tw-w-fit tw-max-w-[70%]"
                        >
                          <motion.span
                            initial={{
                              backgroundColor: theme.lighten,
                              border: `solid 1px ${theme.lighten}`,
                              color: "white",
                              // marginLeft: "auto" : "0px"
                            }}
                            animate={{
                              backgroundColor: theme.lighten,
                              border: `solid 1px ${theme.lighten}`,
                              color: "white",
                              // marginLeft: cnvs.sender == authentication.user.userID? "auto" : "0px"
                            }}
                            className="span_messages_result c1"
                          >
                            <MessageContent content={cnvs.content} />
                          </motion.span>
                          <span className="span_sending_label">Sending...</span>
                        </motion.div>
                      </motion.div>
                    );
                  } else if (cnvs.type == "image") {
                    return (
                      <motion.div
                        key={i}
                        className="div_messages_result tw-items-center"
                      >
                        <motion.div
                          initial={{
                            marginLeft: "auto",
                            alignItems: "flex-end",
                          }}
                          animate={{
                            marginLeft: "auto",
                            alignItems: "flex-end",
                          }}
                          className="tw-flex tw-flex-col tw-w-fit tw-max-w-[70%]"
                        >
                          <div className="div_pending_content_container_sending">
                            <CachedImage
                              src={cnvs.content}
                              className="img_pending_images"
                              onLoad={() => {
                                scrollBottom();
                              }}
                            />
                          </div>
                          <SendingLabel pendingID={cnvs.pendingID} />
                        </motion.div>
                      </motion.div>
                    );
                  } else if (cnvs.type.includes("video")) {
                    return (
                      <motion.div
                        key={i}
                        className="div_messages_result tw-items-center"
                      >
                        <motion.div
                          initial={{
                            marginLeft: "auto",
                            alignItems: "flex-end",
                          }}
                          animate={{
                            marginLeft: "auto",
                            alignItems: "flex-end",
                          }}
                          className="tw-flex tw-flex-col tw-w-fit tw-max-w-[70%]"
                        >
                          <div className="div_pending_content_container_sending">
                            <VideoPlayer
                              src={cnvs.content}
                              className="cl-chat-video-frame"
                              videoClassName="cl-chat-video"
                              onLoadedMetadata={() => {
                                scrollBottom();
                              }}
                            />
                          </div>
                          <SendingLabel pendingID={cnvs.pendingID} />
                        </motion.div>
                      </motion.div>
                    );
                  } else if (cnvs.type.includes("audio")) {
                    return (
                      <motion.div
                        key={i}
                        className="div_messages_result tw-items-center"
                      >
                        <motion.div
                          initial={{
                            marginLeft: "auto",
                            alignItems: "flex-end",
                          }}
                          animate={{
                            marginLeft: "auto",
                            alignItems: "flex-end",
                          }}
                          className="tw-flex tw-flex-col tw-w-full tw-max-w-[70%]"
                        >
                          <div className="div_pending_audio_content_container_sending">
                            <audio
                              src={cnvs.content}
                              controls
                              className="tw-w-full tw-border-[7px]"
                              onLoadedMetadata={() => {
                                scrollBottom();
                              }}
                            />
                          </div>
                          <SendingLabel pendingID={cnvs.pendingID} />
                        </motion.div>
                      </motion.div>
                    );
                  } else {
                    return (
                      <motion.div
                        key={i}
                        className="div_messages_result tw-items-center"
                      >
                        <motion.div
                          initial={{
                            marginLeft: "auto",
                            alignItems: "flex-end",
                          }}
                          animate={{
                            marginLeft: "auto",
                            alignItems: "flex-end",
                          }}
                          className="tw-flex tw-flex-col tw-w-full tw-max-w-[70%]"
                        >
                          <div className="cl-message-file-card tw-w-[calc(100%-20px)] tw-h-[70px] tw-rounded-[7px] tw-flex tw-flex-row tw-items-center tw-pl-[10px] tw-pr-[10px] tw-gap-[5px]">
                            <div className="tw-w-full tw-max-w-[40px]">
                              <IoDocumentOutline
                                style={{ fontSize: conversationFileIconSize }}
                              />
                            </div>
                            <span className="cl-text-caption tw-break-all ellipsis-3-lines tw-font-semibold">
                              {cnvs.name}
                            </span>
                          </div>
                          <SendingLabel pendingID={cnvs.pendingID} />
                        </motion.div>
                      </motion.div>
                    );
                  }
                })}
              {getChannelPreviewParticipants(conversationsetup.conversationid)
                .length > 0 &&
                conversationType !== "conference" && (
                  <div className="div_messages_result tw-w-[calc(100%-20px)] tw-flex tw-justify-center tw-p-[10px]">
                    <div className="tw-bg-[#f0f2f5] tw-w-[calc(100%-20px)] tw-max-w-[calc(400px-20px)] tw-p-[10px] tw-rounded-md">
                      <div className="tw-w-full tw-flex tw-flex-col">
                        <span className="cl-text-body tw-font-semibold tw-font-Inter">
                          Ongoing Call
                        </span>
                      </div>
                      <div className="tw-w-full tw-flex tw-flex-col tw-h-[40px] tw-justify-center">
                        <span className="cl-text-caption tw-font-Inter">
                          {getChannelPreviewParticipants(
                            conversationsetup.conversationid,
                          ).length === 1
                            ? `@${
                                getChannelPreviewParticipants(
                                  conversationsetup.conversationid,
                                )[0].username
                              }`
                            : `${
                                getChannelPreviewParticipants(
                                  conversationsetup.conversationid,
                                ).length
                              } participants`}{" "}
                          joined the call
                        </span>
                      </div>
                      <div className="tw-w-full tw-flex tw-flex-col">
                        <button
                          style={{ backgroundColor: "#dedede" }}
                          onClick={() => {
                            initializeCall("audio");
                          }}
                          className="tw-p-[6px] tw-w-full tw-rounded-md tw-border-none cl-text-body tw-text-white tw-font-semibold tw-cursor-pointer"
                        >
                          Join Call
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              {conversationList.map((cnvs, i) => {
                // The divider sits right above the oldest unread message and
                // breaks a sender run that crosses it - as in ConversationV2.
                const firstUnread = unreadDivider?.messageID === cnvs.messageID;
                const lastRead =
                  !!unreadDivider &&
                  conversationList[i - 1]?.messageID === unreadDivider.messageID;
                return (
                  <Fragment key={cnvs.messageID}>
                    <ContentHandler
                      i={i}
                      cnvs={cnvs}
                      conversationsetup={conversationsetup}
                      members={conversationinfo?.usersWithInfo ?? []}
                      startsRun={
                        startsSenderRun(cnvs, conversationList[i + 1]) ||
                        firstUnread
                      }
                      endsRun={
                        endsSenderRun(cnvs, conversationList[i - 1]) || lastRead
                      }
                      setisReplying={setisReplyingTrigger}
                      setfullImageScreen={setfullImageScreen}
                      scrollBottom={scrollBottom}
                      setunreadmessages={setunreadmessages}
                      theme={theme}
                    />
                    {/* AFTER the message in the DOM, so it draws above it. */}
                    {firstUnread && unreadDivider && (
                      <UnreadDividerLine count={unreadDivider.count} />
                    )}
                  </Fragment>
                );
              })}
              {conversationList.length > 0 && totalMessages > page * range && (
                <div
                  ref={divlazyloaderRef}
                  id="divlazyloader"
                  className="tw-flex tw-items-center tw-justify-center tw--mt-[15px] tw-mb-[5px]"
                >
                  <div className="tw-h-[50px] tw-flex tw-items-center tw-justify-center">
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
                        style={{ fontSize: conversationLoadingIconSize }}
                      />
                    </motion.div>
                  </div>
                </div>
              )}
            </div>
          )}
          </div>
          <FullscreenImageViewer
            src={fullImageScreen.toggle ? fullImageScreen.preview : ""}
            closeIconSize={conversationCloseIconSize}
            onClose={() => {
              setfullImageScreen({ preview: "", toggle: false });
            }}
          />
          {/*
            Colour is no longer animated. `backgroundColor`/`color` were
            literals in the framer-motion objects - #dedede with black text for
            someone else's message - and an animated value is an inline style,
            so the stylesheet could not correct it and the strip stayed a pale
            bar between a dark conversation and a dark composer. The collapse is
            still animated; the colours come from `.cl-composer-strip` and so
            follow a theme switch live. The accent tint for your own message
            stays inline, `theme.primary` being a per-conversation colour rather
            than a token.
          */}
          <motion.div
            initial={{
              height: "0px",
              paddingTop: "0px",
              paddingBottom: "0px",
              borderRadius: "10px",
            }}
            animate={{
              height: isReplying.isReply ? "auto" : "0px",
              paddingTop: isReplying.isReply ? "10px" : "0px",
              paddingBottom: isReplying.isReply ? "10px" : "0px",
              borderRadius: "10px",
            }}
            style={
              replyingToOwnMessage
                ? { backgroundColor: theme.primary }
                : undefined
            }
            id="div_selected_images_container"
            className={`theme_scroller cl-composer-strip${
              replyingToOwnMessage ? " cl-composer-strip--own" : ""
            }`}
          >
            <div className="tw-w-full tw-flex tw-flex-row">
              <div className="tw-flex tw-flex-1 tw-flex-col tw-items-start tw-gap-[2px] ellipsis-3-lines">
                <span className="cl-text-caption tw-font-semibold tw-font-inter ellipsis-1-line">
                  {isReplying.isReply &&
                    (replyingToOwnMessage
                      ? "Replying to your message"
                      : `Replying to ${getMemberInfo(
                          replyingToMessage?.sender,
                        )}`)}
                </span>
                <span className="cl-text-caption tw-font-inter tw-w-full tw-text-left ellipsis-3-lines">
                  {isReplying.isReply &&
                    (replyingToMessage?.messageType === "event" ? (
                      eventMessageReplySummary(replyingToMessage.content, replyingToMessage.isDeleted)
                    ) : replyingToMessage?.messageType === "text" ? (
                      // Raw message content straight into innerHTML before
                      // this - see the note in ReplyingToPreview. The composer
                      // strip is one clipped line, so it takes the plain-text
                      // form.
                      <span className="tw-whitespace-pre-line">
                        {messagePreviewText(replyingToMessage?.content)}
                      </span>
                    ) : (
                      `${
                        messageTypeChecker[
                          replyingToMessage?.messageType?.split("/")[0]
                        ] || "a file"
                      }`
                    ))}
                </span>
              </div>
              <button
                onClick={() => {
                  setisReplying({ isReply: false, replyingTo: "" });
                }}
                className="btn_remove_preview"
              >
                <AiOutlineClose />
              </button>
            </div>
          </motion.div>
          <motion.div
            initial={{
              height: "0px",
              paddingTop: "0px",
              paddingBottom: "0px",
            }}
            animate={{
              height: imgList.length || nonImgList.length > 0 ? "auto" : "0px",
              paddingTop:
                imgList.length || nonImgList.length > 0 ? "10px" : "0px",
              paddingBottom:
                imgList.length || nonImgList.length > 0 ? "10px" : "0px",
            }}
            id="div_selected_images_container"
            className="theme_scroller"
          >
            {nonImgList.map((nonimgl: any, i: number) => {
              if (nonimgl.type.includes("video")) {
                return (
                  <div key={`nonimg_${i}`} className="div_img_selected_preview">
                    <div className="div_btn_remove_container">
                      <button
                        onClick={() => {
                          removeSelectedPreviewNonImg(nonimgl.id);
                        }}
                        className="btn_remove_preview"
                      >
                        <AiOutlineClose
                          style={{ fontSize: conversationCloseIconSize }}
                        />
                      </button>
                    </div>
                    <video
                      src={nonimgl.base}
                      className="img_selected_preview"
                      onClick={() => {
                        removeSelectedPreviewNonImg(nonimgl.id);
                      }}
                    />
                  </div>
                );
              } else if (nonimgl.type.includes("audio")) {
                return (
                  <div
                    title={nonimgl.name}
                    key={`nonimg_${i}`}
                    className="div_img_selected_preview_non_img"
                  >
                    <div className="div_btn_remove_container">
                      <button
                        onClick={() => {
                          removeSelectedPreviewNonImg(nonimgl.id);
                        }}
                        className="btn_remove_preview"
                      >
                        <AiOutlineClose
                          style={{ fontSize: conversationCloseIconSize }}
                        />
                      </button>
                    </div>
                    <div className="img_selected_preview tw-flex tw-flex-col tw-items-center tw-justify-center tw-gap-[7px]">
                      <MdAudiotrack
                        style={{ fontSize: conversationFileIconSize }}
                      />
                      <span className="tw-w-[calc(100%-20px)] cl-text-micro tw-truncate">
                        {nonimgl.name}
                      </span>
                    </div>
                  </div>
                );
              } else {
                return (
                  <div
                    title={nonimgl.name}
                    key={`nonimg_${i}`}
                    className="div_img_selected_preview_non_img"
                  >
                    <div className="div_btn_remove_container">
                      <button
                        onClick={() => {
                          removeSelectedPreviewNonImg(nonimgl.id);
                        }}
                        className="btn_remove_preview"
                      >
                        <AiOutlineClose />
                      </button>
                    </div>
                    <div className="img_selected_preview tw-flex tw-flex-col tw-items-center tw-justify-center tw-gap-[7px]">
                      <IoDocumentOutline
                        style={{ fontSize: conversationFileIconSize }}
                      />
                      <span className="tw-w-[calc(100%-20px)] cl-text-micro tw-truncate">
                        {nonimgl.name}
                      </span>
                    </div>
                  </div>
                );
              }
            })}
            {imgList.map((imgl, i) => {
              return (
                <div key={i} className="div_img_selected_preview">
                  <div className="div_btn_remove_container">
                    <button
                      onClick={() => {
                        removeSelectedPreview(imgl.id);
                      }}
                      className="btn_remove_preview"
                    >
                      <AiOutlineClose />
                    </button>
                  </div>
                  <CachedImage
                    src={imgl.base}
                    className="img_selected_preview"
                  />
                </div>
              );
            })}
          </motion.div>
          <motion.div
            initial={{
              height: "0px",
              paddingTop: "0px",
              paddingBottom: "0px",
            }}
            animate={{
              height:
                linkPreview.status === "ok" && linkPreview.preview
                  ? "auto"
                  : "0px",
              paddingTop:
                linkPreview.status === "ok" && linkPreview.preview
                  ? "10px"
                  : "0px",
              paddingBottom:
                linkPreview.status === "ok" && linkPreview.preview
                  ? "10px"
                  : "0px",
            }}
            className="tw-w-full tw-overflow-hidden tw-px-[10px]"
          >
            {linkPreview.status === "ok" && linkPreview.preview && (
              <LinkPreviewCard
                preview={linkPreview.preview}
                variant="composer"
                onRemove={linkPreview.dismiss}
              />
            )}
          </motion.div>
          <div id="div_send_controls">
            {conversationType !== "conference" && (
              <div id="div_options_send">
                <motion.button
                  whileHover={{
                    backgroundColor: isLoading ? "transparent" : "#e6e6e6",
                    cursor: isLoading ? "default" : "pointer",
                  }}
                  disabled={isConversationDisabled}
                  onClick={() => {
                    sendNonImageFilesProcess();
                  }}
                  className="btn_options_send"
                >
                  <RiAddCircleFill
                    style={{
                      fontSize: conversationComposerIconSize,
                      color: "#90caf9",
                    }}
                  />
                </motion.button>
                <motion.button
                  whileHover={{
                    backgroundColor: isLoading ? "transparent" : "#e6e6e6",
                    cursor: isLoading ? "default" : "pointer",
                  }}
                  disabled={isConversationDisabled}
                  onClick={() => {
                    sendImageProcess();
                  }}
                  className="btn_options_send"
                >
                  <FcAddImage
                    style={{ fontSize: conversationComposerIconSize }}
                  />
                </motion.button>
              </div>
            )}
            <div
              id="div_input_text_content"
              className="cl-conversation-composer"
            >
              {mentionState.open && mentionSuggestions.length > 0 && (
                <div className="cl-mention-suggestion-panel">
                  {mentionSuggestions.map((member, index) => (
                    <button
                      key={member._id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        insertMentionAtCursor(member);
                      }}
                      className={`cl-mention-suggestion-item ${
                        index === mentionActiveIndex
                          ? "cl-mention-suggestion-item--active"
                          : ""
                      }`}
                    >
                      <Avatar
                        id={member._id}
                        entityId={member.entityID}
                        name={member.mentionLabel}
                        src={member.profile}
                        size={28}
                      />
                      <span>{member.displayName}</span>
                    </button>
                  ))}
                </div>
              )}
              <textarea
                // type="text"
                ref={inputMessageRef}
                autoComplete="off"
                id="input_text_content_send"
                onKeyDown={(e) => {
                  if (mentionState.open && mentionSuggestions.length > 0) {
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setMentionActiveIndex((prev) =>
                        prev + 1 >= mentionSuggestions.length ? 0 : prev + 1,
                      );
                      return;
                    }

                    if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setMentionActiveIndex((prev) =>
                        prev - 1 < 0 ? mentionSuggestions.length - 1 : prev - 1,
                      );
                      return;
                    }

                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      insertMentionAtCursor(
                        mentionSuggestions[mentionActiveIndex] ??
                          mentionSuggestions[0],
                      );
                      return;
                    }

                    if (e.key === "Escape") {
                      e.preventDefault();
                      closeMentionSuggestions();
                      return;
                    }
                  }

                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendMessageProcess();
                  }
                }}
                onClick={(e) => {
                  const target = e.currentTarget;
                  updateMentionSuggestions(
                    target.value,
                    target.selectionStart ?? target.value.length,
                  );
                }}
                onKeyUp={(e) => {
                  const target = e.currentTarget;
                  updateMentionSuggestions(
                    target.value,
                    target.selectionStart ?? target.value.length,
                  );
                }}
                className="tw-font-Inter tw-resize-none tw-h-auto tw-whitespace-pre-line"
                disabled={isConversationDisabled}
                placeholder="Write a message...."
                value={messageValue}
                onChange={(e) => {
                  if (!isalreadytyping && e.target.value !== "") {
                    setisalreadytyping(true);
                    IsTypingBroadcastRequest({
                      conversationID: conversationsetup.conversationid,
                      receivers: conversationinfo?.users.map(
                        (mp: any) => mp._id,
                      ),
                    });
                  }
                  setmessageValue(e.target.value);
                  updateMentionSuggestions(
                    e.target.value,
                    e.target.selectionStart ?? e.target.value.length,
                  );
                }}
                onBlur={() => {
                  setTimeout(() => {
                    closeMentionSuggestions();
                  }, 120);
                }}
              ></textarea>
            </div>
            <div id="div_confirm_send">
              <motion.button
                whileHover={{
                  backgroundColor: isLoading ? "transparent" : "#e6e6e6",
                  cursor: isLoading ? "default" : "pointer",
                }}
                onClick={() => {
                  sendMessageProcess();
                }}
                disabled={isConversationDisabled}
                className={`btn_options_send ${
                  isServerConversation
                    ? "cl-conversation-send-button--server"
                    : ""
                }`}
              >
                <IoSend
                  style={{
                    fontSize: conversationComposerIconSize,
                    color: isServerConversation ? "var(--on-brand)" : "white",
                  }}
                />
              </motion.button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

export default memo(
  Conversation,
  (prevProps, nextProps) =>
    prevProps.isMinimized === nextProps.isMinimized &&
    prevProps.theme.primary === nextProps.theme.primary &&
    prevProps.theme.lighten === nextProps.theme.lighten &&
    prevProps.conversationsetup.conversationid ===
      nextProps.conversationsetup.conversationid &&
    prevProps.conversationsetup.type === nextProps.conversationsetup.type &&
    prevProps.conversationsetup.userdetails?._id ===
      nextProps.conversationsetup.userdetails?._id &&
    prevProps.conversationsetup.groupdetails?.groupID ===
      nextProps.conversationsetup.groupdetails?.groupID,
);
