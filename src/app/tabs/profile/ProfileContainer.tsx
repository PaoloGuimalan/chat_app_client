/* eslint-disable react-hooks/rules-of-hooks */
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/exhaustive-deps */
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import Profile from "./user/Profile";
import Diary from "./diary/Diary";
import { GetProfileInfo } from "@/reusables/hooks/requests";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AuthenticationInterface,
  IRealmProfileInfo,
  ProfileUserInfoInterface,
} from "@/reusables/vars/interfaces";
import PageLoader from "@/app/reusables/loaders/PageLoader";
import BrokenLink from "@/app/reusables/catchers/BrokenLink";
import RealmProfile from "./user/RealmProfile";
import CommunityProfile from "../communities/CommunityProfile";
import BotProfile from "./user/BotProfile";
import { useSelector } from "react-redux";
import { useTheme } from "@/reusables/design";
import { isReservedProfilePath } from "@/reusables/routing/profilePaths";
import { useProfilePathsVersion } from "@/reusables/routing/useProfilePaths";

function ProfileContainer() {
  const policyVersion = useProfilePathsVersion();
  const authentication: AuthenticationInterface = useSelector(
    (state: any) => state.authentication,
  );
  const [isError, setisError] = useState<boolean>(false);
  const [profileInfo, setprofileInfo] =
    useState<ProfileUserInfoInterface | null>(null);
  const [realmInfo, setrealmInfo] = useState<IRealmProfileInfo | null>(null);
  const [type, settype] = useState<string | null>(null);

  const params = useParams();

  const location = useLocation();
  const isSharePath = location.pathname.startsWith("/share");
  // Profile data (including mutual contacts) belongs to this route and viewer.
  const requestScope = useMemo(
    () => ({ latestRequest: 0 }),
    [
      params.userID,
      isSharePath,
      authentication.auth,
      authentication.user.userID,
      authentication.active_entity_context?.id,
    ],
  );
  const activeScope = useRef<typeof requestScope | null>(null);
  const [loadedScope, setLoadedScope] = useState<typeof requestScope | null>(null);

  useLayoutEffect(() => {
    activeScope.current = requestScope;
    return () => {
      activeScope.current = null;
    };
  }, [requestScope]);

  const { theme } = useTheme();

  const navigate = useNavigate();

  useEffect(() => {
    if (authentication.auth && isSharePath) {
      navigate(`/${params.userID}`);
    }
  }, [authentication, isSharePath]);

  const GetProfileInfoProcess = (callback: () => void = () => {}) => {
    if (activeScope.current !== requestScope) return;
    if (isReservedProfilePath(params.userID)) {
      setisError(true);
      setLoadedScope(requestScope);
      return;
    }
    const requestNumber = ++requestScope.latestRequest;
    GetProfileInfo({
      userID: params.userID,
    })
      .then((response) => {
        if (activeScope.current !== requestScope) return;
        if (requestNumber !== requestScope.latestRequest) {
          if (response.data) callback();
          return;
        }
        if (response.data) {
          setisError(false);
          settype(response.data.data.type);
          setLoadedScope(requestScope);
          callback();

          if (response.data.data.type === "user") {
            setprofileInfo(response.data.data);
          } else {
            setrealmInfo(response.data.data);
          }
        } else {
          setisError(true);
          setLoadedScope(requestScope);
          setprofileInfo(null);
        }
      })
      .catch((err) => {
        if (
          activeScope.current !== requestScope ||
          requestNumber !== requestScope.latestRequest
        ) return;
        setisError(true);
        setprofileInfo(null);
        setLoadedScope(requestScope);
        console.log(err);
      });
  };

  useEffect(() => {
    GetProfileInfoProcess();
  }, [requestScope, policyVersion]);

  // Do not resolve a reserved root to someone's legacy profile. Studio's
  // load-balancer route can be deployed later without a reload loop here.
  if (isReservedProfilePath(params.userID)) return <BrokenLink label="This path is reserved by Chatterloop." secondaryLabel="This feature is not available here yet." />;

  const content = (
    <Routes>
      <Route
        path="/"
        element={
          loadedScope === requestScope ? (
            isError ? (
              <BrokenLink
                label="Link is broken."
                secondaryLabel="Please check and try again."
              />
            ) : type ? (
              type === "user" ? (
                profileInfo ? (
                  <Profile
                    profileInfo={profileInfo}
                    GetProfileInfoProcess={GetProfileInfoProcess}
                    isSharePage={isSharePath}
                  />
                ) : (
                  <BrokenLink
                    label="Link is broken."
                    secondaryLabel="Please check and try again."
                  />
                )
              ) : realmInfo && type === "bot" ? (
                // Same route and same fetch as every other profile - only the
                // LAYOUT differs. Almost nothing on the page screen applies to
                // a bot: no cover photo to set, no posts to list, no members
                // or roles. Rendering it through RealmProfile would leave an
                // empty banner above an empty feed on every bot.
                <BotProfile
                  botInfo={realmInfo}
                  GetProfileInfoProcess={GetProfileInfoProcess}
                  isSharePage={isSharePath}
                />
              ) : realmInfo && type === "community" ? (
                <CommunityProfile communityId={realmInfo.realm_id} />
              ) : realmInfo && type === "page" ? (
                <RealmProfile
                  realmInfo={realmInfo}
                  GetProfileInfoProcess={GetProfileInfoProcess}
                  isSharePage={isSharePath}
                />
              ) : (
                <BrokenLink
                  label="Link is broken."
                  secondaryLabel="Please check and try again."
                />
              )
            ) : (
              <PageLoader />
            )
          ) : (
            <PageLoader />
          )
        }
      />
      <Route
        path="/diary"
        element={
          !authentication.auth ? (
            <Navigate to="/login" />
          ) : authentication.allowed_modules.includes(
            "module.diary.access",
          ) ? (
            <Diary />
          ) : (
            // Diary isn't available while acting as a page - not a
            // permission failure, just not a module this context has.
            <Navigate to="/" />
          )
        }
      />
    </Routes>
  );

  // The /share/:userID/* route renders this standalone (see App.tsx),
  // bypassing Home.tsx - which is normally what applies the ".cl-redesign"
  // scope (font-size rescaling, scrollbar styling, theme overrides) that
  // Profile/RealmProfile's styling assumes is present. When nested inside
  // Home.tsx instead, that scope already exists higher up, so this only
  // needs to add it for the standalone share path.
  return isSharePath ? (
    <div
      className="cl-redesign"
      data-theme={theme}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
    >
      {content}
    </div>
  ) : (
    content
  );
}

export default ProfileContainer;
