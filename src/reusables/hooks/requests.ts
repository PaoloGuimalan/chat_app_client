import { createRealmAccessRecovery, saveRealmRevocationNotice } from "./realmAccessRecovery";
import type { RoleDefinition } from "@/reusables/vars/roles";
/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-explicit-any */
import axios from "axios";
import { profilePathError } from "../routing/profilePaths";
import {
  activeEntityProfile,
  entityProfileCache,
} from "../cache/entityProfileCache";
import {
  SET_ACTIVE_USERS_LIST,
  SET_AUTHENTICATION,
  SET_CONTACTS_LIST,
  SET_CONTACTS_LIST_OVERRIDE,
  SET_NOTIFICATIONS_LIST,
  SET_NOTIFICATIONS_LIST_OVERRIDE,
  SET_PENDING_MESSAGES_LIST,
} from "../../redux/types";
import { authenticationstate } from "../../redux/actions/states";
import store from "../../redux/store";
import sign from "jwt-encode";
import jwt_decode from "jwt-decode";
import { Dispatch } from "react";
import {
  convertLoginResponse,
  generateUUID,
  generateXNonce,
  compareMessagesDesc,
} from "./reusable";
import { ConvertedResponse } from "../vars/types";
import { PaginationProp } from "../vars/props";
import {
  ConversationFileKind,
  ConversationFilesPage,
  EntitySearchResult,
  EphemeralAudience,
  IContact,
  IEphemeralViewers,
  IMomentRing,
  IMomentTray,
  INewEntry,
  INotificationV2,
  IPost,
  ITagging,
  IThought,
  IThoughtsRail,
  ThoughtMood,
} from "../vars/interfaces";
import { removeNullsFromObject } from "./validatevariables";
import envs from "./env_configs";
import { uploadFiles, UploadError, UploadedFile } from "./mediaUpload";
import type { UploadFeature } from "../vars/uploads";
import {
  clearViewPosts,
  getAllViewCache,
  getSettings,
} from "./localforagehelper";
import jwtDecode from "jwt-decode";
import { ChatCommand } from "./commands";
import {
  friendlyError,
  notifyRequestError,
  notifyResponseFailure,
  pushAlert,
  pushErrorAlert,
  pushResponseAlert,
  resolveErrorMessage,
  resolveResponseMessage,
  toRequestError,
} from "./errormessages";

// const API = envs.CHATTERLOOP_API;
// const USER_SERVICE_API = envs.USER_SERVICE_API;
// const SECRET = envs.SECRET;

const Axios = axios.create();

// The configured instance, exported for callers OUTSIDE this file that must
// reach our own API.
//
// It is not interchangeable with a bare `axios`: the request interceptor below
// attaches X-Nonce and Device-Token, and Django's authentication backend
// rejects a request missing either ("No Nonce defined" / "Device not
// recognized"). Anything hitting a first-party endpoint through plain axios
// gets a 403 that looks like an auth problem and is really a missing header.
export { Axios as firstPartyClient };

const EXTERNAL_URLS = ["https://fonts.gstatic.com/s/e/notoemoji/latest/"];

const isExternalUrl = (url: string) =>
  EXTERNAL_URLS.some((external) => url.startsWith(external));

Axios.interceptors.request.use(async (config) => {
  try {
    const url = config.url ?? "";

    if (isExternalUrl(url)) {
      return config;
    }

    const user = String(
      config.headers["x-access-token"] ||
        localStorage.getItem("authtoken") ||
        "",
    );
    const decoded: { username: string; userID: string } | null = user
      ? jwt_decode(user)
      : null;

    const userID = decoded ? decoded.userID : "guest";

    const nonce = await generateXNonce(userID);
    config.headers["X-Nonce"] = nonce;

    let deviceToken = localStorage.getItem("device");

    if (!deviceToken) {
      deviceToken = generateUUID();
      localStorage.setItem("device", deviceToken);
    }

    config.headers["Device-Token"] = deviceToken;

    return config;
  } catch (error) {
    return Promise.reject(error);
  }
});

const FORCE_LOGOUT_ERROR_CODES = [
  "PROFILE_INCOMPLETE",
  "CONSENT_REQUIRED",
  "ACCOUNT_UNDERAGE",
  "ACCOUNT_INACTIVE",
];

export const RecoverRevokedRealm = createRealmAccessRecovery({
  readToken: () => localStorage.getItem("authtoken"),
  switchBack: (expectedToken, message) => SwitchBackToSelfRequest(store.dispatch, undefined, { expectedToken, message }),
});

Axios.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (!String(error?.config?.url ?? "").endsWith("/api/user/entity/switch-back") &&
        await RecoverRevokedRealm(error?.response?.data, error?.config?.headers?.["x-access-token"])) {
      return Promise.reject(new axios.CanceledError("Acting identity changed."));
    }
    const detail = error?.response?.data?.detail;
    if (
      error?.response?.status === 403 &&
      typeof detail === "string" &&
      FORCE_LOGOUT_ERROR_CODES.some((code) => detail.startsWith(code))
    ) {
      LogoutRequest(store.dispatch);
    }
    return Promise.reject(error);
  },
);

// Shape shared by GetAllowedModulesRequest and AuthCheck below - the active
// entity's real type/name/slug/profile can only be resolved server-side
// (the JWT's `entity` claim is an opaque id with no type flag), so both
// call sites need to merge the same fields into the authentication object.
const buildActiveEntityFields = (result: any) => {
  const { allowed_modules, active_entity, personal_entity_id } = result;
  return {
    allowed_modules,
    active_entity_context: {
      id: active_entity.id,
      is_switched: active_entity.type !== "user",
      personal_entity_id,
      entity_type: active_entity.type,
      realm_type: active_entity.realm_type,
      realm_id: active_entity.realm_id,
      name: active_entity.name,
      slug: active_entity.slug,
      profile: active_entity.profile,
    },
  };
};

const AuthCheck = (dispatch: any) => {
  const authtoken = localStorage.getItem("authtoken");

  // /auth/jwtchecker (Node) now merges allowed_modules/active_entity/
  // personal_entity_id directly into its own response (see
  // resolveAllowedModulesAndContext in the server repo's permissionChecker.js)
  // - no more separate parallel call to Django's /api/entity/me/modules.
  Axios.get(`${envs.CHATTERLOOP_API}/auth/jwtchecker`, {
    headers: {
      "x-access-token": authtoken,
    },
  })
    .then((response) => {
      if (localStorage.getItem("authtoken") !== authtoken) return;
      if (response.data.status) {
        const userData: any = jwt_decode(response.data.result.usertoken);
        // jwtchecker resolves the CURRENT entity's ID and photo, including
        // realms/pages. Start caching immediately, before delayed Redux setup.
        void entityProfileCache.sync(
          activeEntityProfile({
            auth: true,
            active_entity_context: response.data.result.active_entity,
          }),
          authtoken,
        );
        // console.log(userData)
        setTimeout(() => {
          if (localStorage.getItem("authtoken") !== authtoken) return;
          const restoredAuthentication = {
            ...authenticationstate,
            auth: true,
            user: {
              userID: userData._id,
              username: userData.userID,
              fullName: {
                firstName: userData.fullname.firstName,
                middleName: userData.fullname.middleName,
                lastName: userData.fullname.lastName,
              },
              email: userData.email,
              birthdate: userData.birthdate,
              gender: userData.gender,
              isActivated: userData.isActivated,
              isVerified: userData.isVerified,
              isPrivate: userData.isPrivate,
              isComplete: userData.isComplete,
              pendingConsents: userData.pending_consents || [],
              profile: userData.profile,
              coverphoto: userData.coverphoto || "",
              entity_id: userData.entity_id,
            },
            ...buildActiveEntityFields(response.data.result),
          };
          dispatch({
            type: SET_AUTHENTICATION,
            payload: { authentication: restoredAuthentication },
          });
        }, 2000);
      } else {
        setTimeout(() => {
          if (localStorage.getItem("authtoken") !== authtoken) return;
          dispatch({
            type: SET_AUTHENTICATION,
            payload: {
              authentication: {
                ...authenticationstate,
                auth: false,
              },
            },
          });
        }, 2000);
      }
    })
    .catch((err) => {
      if (localStorage.getItem("authtoken") !== authtoken) return;
      dispatch({
        type: SET_AUTHENTICATION,
        payload: {
          authentication: {
            ...authenticationstate,
            auth: false,
          },
        },
      });
      console.log(err);
    });
};

const LoginRequest = (
  params: any,
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  const payload = params;
  // const encodedPayload = sign(payload, envs.SECRET);

  // previous: `${envs.CHATTERLOOP_API}/auth/login`
  Axios.post(`${envs.USER_SERVICE_API}/api/user/auth`, payload)
    .then((response) => {
      if (response.data.status) {
        localStorage.setItem("authtoken", response.data.result.authtoken);
        const userDataRaw: any = jwt_decode(response.data.result.usertoken);
        const userData: ConvertedResponse = convertLoginResponse(userDataRaw);

        const loggedInAuthentication = {
          ...authenticationstate,
          auth: true,
          user: {
            userID: userData.id,
            username: userData.username,
            fullName: {
              firstName: userData.fullname.firstName,
              middleName: userData.fullname.middleName,
              lastName: userData.fullname.lastName,
            },
            birthdate: userData.birthdate,
            gender: userData.gender,
            email: userData.email,
            isActivated: userData.isActivated,
            isVerified: userData.isVerified,
            isPrivate: userData.isPrivate,
            isComplete: userData.isComplete,
            pendingConsents: userData.pendingConsents,
            entity_id: userData.entity_id,
            profile: userData.profile,
            coverphoto: userData.coverphoto || "",
          },
          // UserAuthentication.post() now merges allowed_modules/
          // active_entity/personal_entity_id into the same response - no
          // separate GetAllowedModulesRequest follow-up call needed.
          ...buildActiveEntityFields(response.data.result),
        };
        dispatch({
          type: SET_AUTHENTICATION,
          payload: { authentication: loggedInAuthentication },
        });
        pushAlert(
          dispatch,
          "success",
          "You have been Logged In.",
          currentAlertState,
        );
      } else {
        pushResponseAlert(
          dispatch,
          response,
          "We couldn't sign you in. Check your details and try again.",
          currentAlertState,
        );
        // console.log(response.data)
      }
      setisWaitingRequest(false);
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't sign you in. Check your details and try again.",
        currentAlertState,
      );
      setisWaitingRequest(false);
      // console.log(err)
    });
};

// Single source of truth for both allowed_modules and active_entity_context -
// MyAllowedModules (Django) resolves the active entity's real type/name/slug
// server-side, since the JWT's `entity` claim is an opaque id with no type
// flag: the frontend cannot tell "am I acting as myself or a page" from the
// token alone, especially after a page reload. Call this after login,
// session restore, and every switch.
const GetAllowedModulesRequest = (
  dispatch: Dispatch<any>,
  currentAuthentication: any,
) => {
  Axios.get(`${envs.USER_SERVICE_API}/api/entity/me/modules`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      if (response.data.status) {
        dispatch({
          type: SET_AUTHENTICATION,
          payload: {
            authentication: {
              ...currentAuthentication,
              ...buildActiveEntityFields(response.data.result),
            },
          },
        });
      }
    })
    .catch((err) => {
      console.log(err);
    });
};

// Switches the account's active entity from itself to a page it
// administers (or, via SwitchBackToSelfRequest below, back again) -
// re-issues the authtoken with a different `entity` claim server-side, so
// everything downstream (post authorship, permission checks) attributes to
// the page instead of the personal user. Direct page-to-page switching is
// allowed; the backend validates membership against the account's own
// entity regardless of which entity is currently active.
const SwitchEntityRequest = (
  realmId: string,
  dispatch: Dispatch<any>,
  currentAlertState: any,
) => {
  return Axios.post(
    `${envs.USER_SERVICE_API}/api/user/entity/switch`,
    { realm_id: realmId },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        localStorage.setItem("authtoken", response.data.result.authtoken);
        // A switch changes almost everything downstream (post authorship,
        // module gating, permission checks, socket rooms), so an in-place
        // redux patch risks leaving stale state (messages, notifications,
        // call state, cached lists) built for the old identity. Reloading
        // re-runs the whole boot sequence (AuthCheck, which now gets
        // allowed_modules/active_entity merged into its own jwtchecker
        // response) against the new token instead, so everything settles
        // clean.
        window.location.reload();
        return true;
      }
      pushResponseAlert(
        dispatch,
        response,
        "We couldn't switch to that page.",
        currentAlertState,
      );
      return false;
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't switch to that page.",
        currentAlertState,
      );
      return false;
    });
};

const SwitchBackToSelfRequest = (
  dispatch: Dispatch<any>,
  currentAlertState: any,
  recovery?: { expectedToken: string; message: string },
) => {
  return Axios.post(
    `${envs.USER_SERVICE_API}/api/user/entity/switch-back`,
    {},
    {
      headers: {
        "x-access-token": recovery?.expectedToken ?? localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (recovery && localStorage.getItem("authtoken") !== recovery.expectedToken) return false;
      if (response.data.status) {
        localStorage.setItem("authtoken", response.data.result.authtoken);
        // Same reasoning as SwitchEntityRequest above - reload rather than
        // patch redux in place, so nothing built for the page identity
        // (messages, notifications, call state, cached lists) lingers once
        // switched back to the personal user.
        if (recovery) {
          saveRealmRevocationNotice(window.sessionStorage, response.data.result.personal_entity_id, recovery.message);
          const personal = jwt_decode<{ username?: string }>(response.data.result.authtoken);
          window.location.replace(personal.username ? `/${encodeURIComponent(personal.username)}` : "/");
        } else window.location.reload();
        return true;
      }
      pushResponseAlert(
        dispatch,
        response,
        "We couldn't switch back to your own account.",
        currentAlertState,
      );
      return false;
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't switch back to your own account.",
        currentAlertState,
      );
      return false;
    });
};

export interface SwitchablePage {
  realm_id: string;
  entity_id: string;
  name: string;
  slug: string | null;
  profile: string | null;
}

// The pages this account may act as - read off the account, not the acting
// entity. /api/realm/my-list answers for the acting entity, so while switched
// into one page it lists that page alone. Falls back to it for a user_service
// that predates /entity/pages, where that is the best there is.
const GetSwitchablePagesRequest = async (): Promise<SwitchablePage[]> => {
  const headers = { "x-access-token": localStorage.getItem("authtoken") };
  try {
    const response = await Axios.get(
      `${envs.USER_SERVICE_API}/api/user/entity/pages`,
      { headers },
    );
    if (response.data?.status && Array.isArray(response.data.result?.pages)) {
      return response.data.result.pages;
    }
  } catch (err: any) {
    if (err?.response?.status !== 404) throw err;
  }
  const response = await Axios.get(
    `${envs.USER_SERVICE_API}/api/realm/my-list`,
    {
      headers,
      params: { page: 1, page_size: 50, type: "page" },
    },
  );
  return (response.data?.results ?? [])
    .filter((realm: any) => realm.is_admin)
    .map((realm: any) => ({
      realm_id: realm.id,
      entity_id: String(realm.entity?.id ?? realm.entity ?? ""),
      name: realm.name,
      slug: realm.slug ?? null,
      profile: realm.profile ?? null,
    }));
};

const ThirdPartyAuthenticationRequest = (
  params: any,
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  const payload = params;
  // const encodedPayload = sign(payload, envs.SECRET);

  // previous: `${envs.CHATTERLOOP_API}/auth/login`
  Axios.post(`${envs.USER_SERVICE_API}/api/user/tp_auth`, payload)
    .then((response) => {
      if (response.data.status) {
        localStorage.setItem("authtoken", response.data.result.authtoken);
        const userDataRaw: any = jwt_decode(response.data.result.usertoken);
        const userData: ConvertedResponse = convertLoginResponse(userDataRaw);

        const loggedInAuthentication = {
          ...authenticationstate,
          auth: true,
          user: {
            userID: userData.userID,
            username: userData.username,
            fullName: {
              firstName: userData.fullname.firstName,
              middleName: userData.fullname.middleName,
              lastName: userData.fullname.lastName,
            },
            birthdate: userData.birthdate,
            gender: userData.gender,
            email: userData.email,
            isActivated: userData.isActivated,
            isVerified: userData.isVerified,
            isPrivate: userData.isPrivate,
            isComplete: userData.isComplete,
            pendingConsents: userData.pendingConsents,
            entity_id: userData.entity_id,
            profile: userData.profile,
            coverphoto: userData.coverphoto || "",
          },
          // ThirdPartyAuthentication.post() now merges allowed_modules/
          // active_entity/personal_entity_id into the same response - no
          // separate GetAllowedModulesRequest follow-up call needed.
          ...buildActiveEntityFields(response.data.result),
        };
        dispatch({
          type: SET_AUTHENTICATION,
          payload: { authentication: loggedInAuthentication },
        });
        pushAlert(
          dispatch,
          "success",
          "You have been Logged In.",
          currentAlertState,
        );
      } else {
        pushResponseAlert(
          dispatch,
          response,
          "We couldn't sign you in with that account.",
          currentAlertState,
        );
        // console.log(response.data)
      }
      setisWaitingRequest(false);
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't sign you in with that account.",
        currentAlertState,
      );
      setisWaitingRequest(false);
      // console.log(err)
    });
};

const RegisterRequest = (
  params: any,
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  const payload = params;
  // const encodedPayload = sign(payload, envs.SECRET);

  // `${envs.CHATTERLOOP_API}/auth/register`
  Axios.post(`${envs.USER_SERVICE_API}/api/user/me`, payload)
    .then((response) => {
      if (response.data.status) {
        localStorage.setItem("authtoken", response.data.authtoken);

        const userDataRaw: any = jwt_decode(response.data.usertoken);
        const userData: ConvertedResponse = convertLoginResponse(userDataRaw);

        const registeredAuthentication = {
          ...authenticationstate,
          auth: true,
          user: {
            userID: response.data.userID,
            username: response.data.username,
            fullName: {
              firstName: payload.firstName,
              middleName: payload.middleName,
              lastName: payload.lastName,
            },
            email: payload.email,
            isActivated: true,
            isVerified: false,
            isComplete: userData.isComplete,
            pendingConsents: userData.pendingConsents,
            entity_id: userData.entity_id,
          },
          // UserAccountManagement.post() (register) now merges
          // allowed_modules/active_entity/personal_entity_id into the same
          // response (top-level, not nested under .result, matching this
          // endpoint's existing flat response shape) - no separate
          // GetAllowedModulesRequest follow-up call needed.
          ...buildActiveEntityFields(response.data),
        };
        dispatch({
          type: SET_AUTHENTICATION,
          payload: { authentication: registeredAuthentication },
        });
        pushAlert(
          dispatch,
          "success",
          "You have been registered!",
          currentAlertState,
        );
      } else {
        pushResponseAlert(
          dispatch,
          response,
          "We couldn't create your account. Check your details and try again.",
          currentAlertState,
        );
      }
      setisWaitingRequest(false);
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't create your account. Check your details and try again.",
        currentAlertState,
      );
      setisWaitingRequest(false);
    });
};

const LogoutRequest = (dispatch: Dispatch<any>) => {
  localStorage.removeItem("authtoken");
  dispatch({
    type: SET_AUTHENTICATION,
    payload: {
      authentication: {
        ...authenticationstate,
        auth: false,
      },
    },
  });
};

/**
 * The public account-deletion flow (user_service PublicAccountDeletion).
 *
 * Unlike almost everything else in this file these take no dispatch: the page
 * is rendered outside the app shell for a logged-out visitor, so there is no
 * store to write to and no alert bar to raise. They resolve rather than throw,
 * because a 400 here is an ordinary outcome - a wrong code - not an exception.
 *
 * Deliberately NOT sending an auth token. The endpoints strip their
 * authenticators, and the whole point of the flow is that it works for someone
 * who cannot sign in.
 */
type DeletionStepResult = {
  ok: boolean;
  status: number;
  data: any;
  message: string;
};

const postDeletionStep = async (
  step: "lookup" | "request" | "confirm",
  payload: Record<string, string>,
): Promise<DeletionStepResult> => {
  try {
    const response = await Axios.post(
      `${envs.USER_SERVICE_API}/api/user/deletion/${step}`,
      payload,
    );
    return {
      ok: true,
      status: response.status,
      data: response.data,
      message: response.data?.message ?? "",
    };
  } catch (error: any) {
    return {
      ok: false,
      status: error?.response?.status ?? 0,
      data: error?.response?.data,
      message: resolveErrorMessage(
        error,
        "We couldn't complete that step. Please try again.",
      ),
    };
  }
};

const LookupAccountForDeletion = (email: string) =>
  postDeletionStep("lookup", { email });

const RequestAccountDeletionCode = (email: string) =>
  postDeletionStep("request", { email });

const ConfirmAccountDeletion = (email: string, code: string) =>
  postDeletionStep("confirm", { email, code });

/**
 * Asks for a fresh signup verification code.
 *
 * Authenticated - registration already returned a token, so the address comes
 * from the account server-side and is never sent from here. Resolves rather
 * than throws so the caller can show the 429 cooldown message as ordinary copy
 * instead of an error.
 */
const ResendVerificationCodeRequest = async (): Promise<{
  ok: boolean;
  status: number;
  message: string;
}> => {
  try {
    const response = await Axios.post(
      `${envs.USER_SERVICE_API}/api/user/verification/resend`,
      {},
      { headers: { "x-access-token": localStorage.getItem("authtoken") } },
    );
    return {
      ok: true,
      status: response.status,
      message: response.data?.message ?? "A new code is on its way.",
    };
  } catch (error: any) {
    return {
      ok: false,
      status: error?.response?.status ?? 0,
      message: resolveErrorMessage(
        error,
        "We couldn't send a new code. Please try again.",
      ),
    };
  }
};

const VerifyCodeRequest = (
  params: any,
  dispatch: Dispatch<any>,
  currentState: any,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  const payload = params;
  // const encodedPayload = sign(payload, envs.SECRET);

  // `${envs.CHATTERLOOP_API}/auth/emailverify`
  Axios.post(`${envs.USER_SERVICE_API}/api/user/verification`, payload, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      if (response.data.status) {
        dispatch({
          type: SET_AUTHENTICATION,
          payload: {
            authentication: {
              // Spreading currentState (not just currentState.user) matters -
              // this reducer fully replaces the authentication object, so
              // omitting it would silently drop active_entity_context/
              // allowed_modules and white-screen the app.
              ...currentState,
              auth: true,
              user: {
                ...currentState.user,
                isVerified: true,
              },
            },
          },
        });
        pushAlert(
          dispatch,
          "success",
          "Your account is now verified.",
          currentAlertState,
        );
        // console.log(response.data)
      } else {
        pushResponseAlert(
          dispatch,
          response,
          "We couldn't verify that code. Check it and try again.",
          currentAlertState,
        );
      }
      setisWaitingRequest(false);
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't verify that code. Check it and try again.",
        currentAlertState,
      );
      setisWaitingRequest(false);
      // console.log(err);
    });
};

const SearchRequest = (
  params: any,
  dispatch: Dispatch<any>,
  setisLoading: any,
  currentAlertState: any,
  setsearchresults: any,
) => {
  const searchdata = params.searchdata;

  Axios.get(
    `${envs.USER_SERVICE_API}/api/user/search/${searchdata}/?page=1&page_size=10`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      setisLoading(false);
      setsearchresults(response.data.results);
    })
    .catch((err) => {
      setisLoading(false);
      setsearchresults([]);
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't run that search. Please try again.",
        currentAlertState,
      );
    });
};

// Search v2 - unified entity search (users + realms/pages), used by post
// tagging. Same callback signature as SearchRequest so it's a drop-in, plus
// optional `types` / `realmTypes` (comma lists) to scope which kinds come back.
const EntitySearchRequest = (
  params: any,
  dispatch: Dispatch<any>,
  setisLoading: any,
  currentAlertState: any,
  setsearchresults: any,
) => {
  const searchdata = params.searchdata;
  const types = params.types || "user,realm";
  const realmTypes = params.realmTypes || "page";

  Axios.get(
    `${envs.USER_SERVICE_API}/api/entity/search/${encodeURIComponent(
      searchdata,
    )}/?page=1&page_size=15&types=${types}&realm_types=${realmTypes}${params.communityEntityId ? `&community_entity_id=${encodeURIComponent(params.communityEntityId)}` : ""}`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      setisLoading(false);
      setsearchresults(response.data.results);
    })
    .catch((err) => {
      setisLoading(false);
      setsearchresults([]);
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't run that search. Please try again.",
        currentAlertState,
      );
    });
};

/**
 * The same entity search, as suggestions while somebody types - a promise
 * that can be cancelled. Each keystroke aborts the last request, so a slow
 * answer for "ju" can never land on top of the answer for "juan". Quiet on
 * failure: a suggestion list that cannot load just stays empty.
 */
const EntitySuggestRequest = async (
  query: string,
  {
    types = "user,realm",
    realmTypes = "page",
    signal,
  }: { types?: string; realmTypes?: string; signal?: AbortSignal } = {},
): Promise<EntitySearchResult[]> => {
  const response = await Axios.get(
    `${envs.USER_SERVICE_API}/api/entity/search/${encodeURIComponent(
      query,
    )}/?page=1&page_size=8&types=${types}&realm_types=${realmTypes}`,
    {
      headers: { "x-access-token": localStorage.getItem("authtoken") },
      signal,
    },
  );
  return Array.isArray(response.data?.results) ? response.data.results : [];
};

// --- Search v2 (redesigned Search page) ---------------------------------
// Each section has its OWN paginated endpoint (people / realms / posts) for
// the "See all" infinite scrolls; the overview endpoint settles all three
// section previews in one round-trip on query change. All four are NEW
// routes - nothing the live mobile app calls is touched. Promise-based like
// GetFollowRealmRequest; callers own loading state and error alerts.

const SearchOverviewRequest = async (searchdata: string) => {
  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/entity/search/v2/overview/${encodeURIComponent(
      searchdata,
    )}/`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  ).then((response) => {
    // { status, result: { people: {has_more, results}, realms: {...}, posts: {...} } }
    return response.data.status ? response.data.result : null;
  });
};

/**
 * Popular Topics for the newsfeed sidebar.
 *
 * Counts and participant faces come back filtered to what THIS viewer may see
 * - the endpoint applies the feed's own post-visibility rule - so two accounts
 * can legitimately receive different numbers for the same topic. Nothing here
 * should cache the result across accounts.
 */
const GetPopularTopicsRequest = async (params: { limit?: number } = {}) => {
  const limit = params.limit ?? 8;
  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/interests/popular/?limit=${limit}`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  ).then((response) => response.data);
};

/**
 * One page of the posts inside a topic.
 *
 * Separate from GetPopularTopicsRequest deliberately: the sidebar's list is
 * small and fetched once when the feed mounts, while this is page-sized and
 * fetched only when a topic is opened. `slug` is the interest's normalized
 * name - the same string a hashtag normalises to.
 *
 * Returns the standard paginated envelope plus a `topic` object naming what
 * is being listed, so a drill-down header needs no second request.
 */
const GetTopicPostsRequest = async (params: {
  slug: string;
  page?: number;
  page_size?: number;
}) => {
  const page = params.page ?? 1;
  const pageSize = params.page_size ?? 10;
  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/interests/topics/${encodeURIComponent(
      params.slug,
    )}/posts/?page=${page}&page_size=${pageSize}`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  ).then((response) => response.data);
};

/**
 * Why a post or comment of yours was removed.
 *
 * The ONLY read path that returns soft-deleted content, and it is gated to the
 * owner and platform staff - see user_service entity/moderation_views.py.
 * A 404 here means either no such record OR no permission; the server
 * deliberately does not distinguish, so callers must not either.
 */
const GetModerationDetailRequest = async (moderationId: string) => {
  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/entity/moderation/${encodeURIComponent(
      moderationId,
    )}/`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  ).then((response) => response.data);
};

// --- Network v2 (redesigned Contacts page) -------------------------------
// Sectioned endpoints: one overview call settles all four section previews
// on page init, then each section pages its OWN route for the "See all"
// infinite scrolls. All NEW routes - /api/user/contacts stays untouched for
// the live mobile app. Follow back / Unfollow reuse the existing
// FollowRealmRequest / UnfollowRealmRequest below (already entity-generic).

const NetworkOverviewRequest = async () => {
  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/entity/network/overview`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  ).then((response) => {
    // { connections: {has_more,total,results}, followers, following, groups }
    return response.data;
  });
};

const NetworkSectionRequest = async (
  section: "connections" | "followers" | "following" | "follow-requests",
  page: number,
  pageSize: number,
) => {
  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/entity/network/${section}`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
      params: { page, page_size: pageSize },
    },
  ).then((response) => {
    // DRF pagination: { count, next, previous, results }
    return response.data;
  });
};

// Approve / decline a pending follow request addressed to the acting entity.
// Only a PRIVATE profile ever has these: following a public profile is
// established immediately and never reaches this call.
//
// `target_id` is the REQUESTER's entity id (the followee is always the caller
// - you can only answer requests made to you), which is what the
// follow_request notification carries as its referenceID. The action travels
// as a header to match the contact-request accept/reject call.
//
// Signature deliberately mirrors AcceptContactRequest so the Notifications
// page treats both request kinds identically - same busy flag, same alerts.
const AnswerFollowRequest = (
  params: { target_id: string; action: "approve" | "decline" },
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisDisabledByRequest: any,
) => {
  Axios.put(
    `${envs.USER_SERVICE_API}/api/realm/follow`,
    { target_id: params.target_id },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
        action: params.action,
      },
    },
  )
    .then((response) => {
      pushAlert(
        dispatch,
        response.data.status ? "success" : "warning",
        resolveResponseMessage(
          response,
          "We couldn't answer that follow request.",
        ),
        currentAlertState,
      );
      setisDisabledByRequest(false);
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't answer that follow request.",
        currentAlertState,
      );
      setisDisabledByRequest(false);
    });
};

// Group chat shortcuts for the Contacts page's rail. Separate service from
// the sections above: conversations live in Mongo on the NODE side, and
// these are shortcuts into threads you're actually in - not a realm list.
// jwt-signed like the rest of the Node routes.
const GroupShortcutsRequest = async (page: number, range: number) => {
  return await Axios.get(`${envs.CHATTERLOOP_API}/m/v2/group-shortcuts`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
      page,
      range,
    },
  }).then((response) => {
    if (!response.data.status) return null;
    // { items, total, next }
    const decoded: any = jwt_decode(response.data.result);
    return decoded;
  });
};

const SearchPeopleRequest = async (
  searchdata: string,
  page: number,
  pageSize: number,
) => {
  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/entity/search/v2/people/${encodeURIComponent(
      searchdata,
    )}/`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
      params: { page, page_size: pageSize },
    },
  ).then((response) => {
    // DRF pagination: { count, next, previous, results }
    return response.data;
  });
};

const SearchRealmsRequest = async (
  searchdata: string,
  page: number,
  pageSize: number,
  realmTypes: string = "all",
) => {
  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/entity/search/v2/realms/${encodeURIComponent(
      searchdata,
    )}/`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
      params: { page, page_size: pageSize, realm_types: realmTypes },
    },
  ).then((response) => {
    return response.data;
  });
};

// The bots section. The overview has always returned it - this is the paginated
// "See all" behind it, matching the people/realms shape exactly.
const SearchBotsRequest = async (
  searchdata: string,
  page: number,
  pageSize: number,
) => {
  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/entity/search/v2/bots/${encodeURIComponent(
      searchdata,
    )}/`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
      params: { page, page_size: pageSize },
    },
  ).then((response) => {
    // DRF pagination: { count, next, previous, results }
    return response.data;
  });
};

const SearchPostsRequest = async (
  searchdata: string,
  page: number,
  pageSize: number,
) => {
  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/newsfeed/search/v2/posts/${encodeURIComponent(
      searchdata,
    )}/`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
      params: { page, page_size: pageSize },
    },
  ).then((response) => {
    return response.data;
  });
};

// One-click join for a PUBLIC GROUP realm (search redesign). Returns
// { already_member, conversation_id, realm_id } - conversation_id feeds
// straight into /messages/<id> since a group's conversationID is its
// realm_id.
const JoinRealmGroupRequest = async (payload: { realm_id: string }) => {
  return await Axios.post(
    `${envs.USER_SERVICE_API}/api/realm/join/v2`,
    payload,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  ).then((response) => {
    return response.data.status ? response.data.result : null;
  });
};

const ContactRequest = (
  params: any,
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisDisabledByRequest: any,
) => {
  const payload = params;
  // const encodedPayload = sign(payload, envs.SECRET);
  // ${envs.CHATTERLOOP_API}/u/requestContact`
  Axios.post(`${envs.USER_SERVICE_API}/api/user/contacts`, payload, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      if (response.data.status) {
        pushAlert(
          dispatch,
          "success",
          resolveResponseMessage(
            response,
            "Your contact request has been sent.",
          ),
          currentAlertState,
        );
      } else {
        pushResponseAlert(
          dispatch,
          response,
          "We couldn't send that contact request.",
          currentAlertState,
        );
      }
      setisDisabledByRequest(false);
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't send that contact request.",
        currentAlertState,
      );
      setisDisabledByRequest(false);
    });
};

const DeclineContactRequest = (
  params: any,
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisDisabledByRequest: any,
) => {
  const payload = params;
  // const encodedPayload = sign(payload, envs.SECRET);
  // ${envs.CHATTERLOOP_API}/u/requestContact`
  Axios.delete(`${envs.USER_SERVICE_API}/api/user/contacts`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
      action: payload.action,
    },
    data: {
      connection_id: payload.connection_id,
      to_user_id: payload.to_user_id,
    },
  })
    .then((response) => {
      pushAlert(
        dispatch,
        "success",
        resolveResponseMessage(response, "Your contacts have been updated."),
        currentAlertState,
      );
      setisDisabledByRequest(false);
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't update that contact request.",
        currentAlertState,
      );
      setisDisabledByRequest(false);
    });
};

const NotificationInitRequest = (
  page: number,
  range: number,
  dispatch: Dispatch<any>,
  setisLoading: any,
) => {
  Axios.get(`${envs.CHATTERLOOP_API}/u/getNotifications`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
      page: page || 1,
      range: range || 20,
    },
  })
    .then((response) => {
      if (response.data.status) {
        const decodedResult: any = jwt_decode(response.data.result);

        dispatch({
          type: SET_NOTIFICATIONS_LIST,
          payload: {
            notficationslist: {
              list: decodedResult.notifications,
              totalunread: decodedResult.totalunread,
              total: decodedResult.total,
              next: decodedResult.next,
            },
          },
        });
      }
      setisLoading(false);
    })
    .catch((err) => {
      setisLoading(false);
      console.log(err);
    });
};

const NotificationOverrideRequest = (
  page: number,
  range: number,
  dispatch: Dispatch<any>,
  setisLoading: any,
) => {
  Axios.get(`${envs.CHATTERLOOP_API}/u/getNotifications`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
      page: page || 1,
      range: range || 20,
    },
  })
    .then((response) => {
      if (response.data.status) {
        const decodedResult: any = jwt_decode(response.data.result);

        dispatch({
          type: SET_NOTIFICATIONS_LIST_OVERRIDE,
          payload: {
            notficationslist: {
              list: decodedResult.notifications,
              totalunread: decodedResult.totalunread,
              total: decodedResult.total,
              next: decodedResult.next,
            },
          },
        });
      }
      setisLoading(false);
    })
    .catch((err) => {
      setisLoading(false);
      console.log(err);
    });
};

// --- Notifications v2 (redesigned Notifications page) --------------------
// Sectioned endpoints: one overview call settles all three column previews;
// each section has its OWN paginated route for the per-column / detail
// infinite scrolls. All NEW Node routes - /u/getNotifications and
// /u/readnotifications stay untouched for the live mobile app (and keep
// serving the topbar badge + SSE flow here too). Responses are jwt-signed
// like v1, hence the jwt_decode.

const NotificationsOverviewV2Request = async (previewRange: number = 8) => {
  return await Axios.get(
    `${envs.CHATTERLOOP_API}/u/v2/notifications/overview`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
        range: previewRange,
      },
    },
  ).then((response) => {
    if (!response.data.status) return null;
    const decoded: any = jwt_decode(response.data.result);
    return decoded;
  });
};

const NotificationsSectionV2Request = async (
  section: "activity" | "connections" | "system",
  page: number,
  range: number,
) => {
  return await Axios.get(
    `${envs.CHATTERLOOP_API}/u/v2/notifications/${section}`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
        page,
        range,
      },
    },
  ).then((response) => {
    if (!response.data.status) return null;
    const decoded: any = jwt_decode(response.data.result);
    return decoded;
  });
};

// --- Notifications, grouped ----------------------------------------------
// The same sections as rows the way the reader sees them: one row for
// "Maya and 4 others reacted to your post", expanding to the five.
//
// Falls back to the ungrouped routes, every notification its own group, when
// the grouped ones are not there - so this ships safely ahead of the server.

/** An ungrouped section, every notification a group of one. */
const asSingleGroups = (section: any) =>
  section
    ? {
        groups: (section.items ?? []).map((n: any) => ({
          key: String(n.notificationID),
          count: 1,
          unread: n.isRead ? 0 : 1,
          actorCount: 1,
          action: null,
          items: [n],
        })),
        total: section.total ?? 0,
        unread: section.unread ?? 0,
        next: !!section.next,
      }
    : null;

const NotificationsGroupedOverviewRequest = async (
  previewRange: number = 8,
) => {
  try {
    const response = await Axios.get(
      `${envs.CHATTERLOOP_API}/u/v2/notifications/grouped/overview`,
      {
        headers: {
          "x-access-token": localStorage.getItem("authtoken"),
          range: previewRange,
        },
      },
    );
    if (response.data.status) {
      return jwt_decode(response.data.result) as any;
    }
  } catch (err) {
    console.log(err);
  }
  const ungrouped = await NotificationsOverviewV2Request(previewRange);
  if (!ungrouped) return null;
  return {
    activity: asSingleGroups(ungrouped.activity),
    connections: asSingleGroups(ungrouped.connections),
    system: asSingleGroups(ungrouped.system),
  };
};

const NotificationsGroupedSectionRequest = async (
  section: "activity" | "connections" | "system",
  page: number,
  range: number,
) => {
  try {
    const response = await Axios.get(
      `${envs.CHATTERLOOP_API}/u/v2/notifications/grouped/${section}`,
      {
        headers: {
          "x-access-token": localStorage.getItem("authtoken"),
          page,
          range,
        },
      },
    );
    if (response.data.status) {
      return jwt_decode(response.data.result) as any;
    }
  } catch (err) {
    console.log(err);
  }
  return asSingleGroups(
    await NotificationsSectionV2Request(section, page, range),
  );
};

const ReadNotificationsRequest = (items: INotificationV2[] = []) => {
  const community_summaries = items
    .filter(item => (item.type === "community_admin_activity" || item.type === "event_admin_activity")
      && typeof item.notificationID === "string" && item.notificationID.length > 0)
    .map(item => ({ notificationID: item.notificationID }));
  return Axios.post(
    `${envs.CHATTERLOOP_API}/u/readnotifications`,
    { community_summaries },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        // OK
      }
    })
    .catch((err) => {
      console.log(err);
    });
};

// const DeclineContactRequest = (
//   params: any,
//   dispatch: Dispatch<any>,
//   currentAlertState: any,
//   setisDisabledByRequest: any
// ) => {
//   const payload = params;
//   const encodedPayload = sign(payload, envs.SECRET);

//   Axios.post(
//     `${envs.CHATTERLOOP_API}/u/declineContactRequest`,
//     {
//       token: encodedPayload,
//     },
//     {
//       headers: {
//         "x-access-token": localStorage.getItem("authtoken"),
//       },
//     }
//   )
//     .then((response) => {
//       if (response.data.status) {
//         // dispatch({ type: SET_ALERTS, payload:{
//         //     alerts: [
//         //       ...currentAlertState,
//         //       {
//         //         id: currentAlertState.length,
//         //         type: "success",
//         //         content: response.data.message
//         //       }
//         //     ]
//         // }})
//       } else {
//         dispatch({
//           type: SET_ALERTS,
//           payload: {
//             alerts: {
//               id: currentAlertState.length,
//               type: "warning",
//               content: response.data.message,
//             },
//           },
//         });
//       }
//       // setisDisabledByRequest(false)
//     })
//     .catch((err) => {
//       dispatch({
//         type: SET_ALERTS,
//         payload: {
//           alerts: {
//             id: currentAlertState.length,
//             type: "error",
//             content: err.message,
//           },
//         },
//       });
//       setisDisabledByRequest(false);
//     });
// };

const AcceptContactRequest = (
  params: any,
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisDisabledByRequest: any,
) => {
  const payload = params;
  // const encodedPayload = sign(payload, envs.SECRET);

  // `${envs.CHATTERLOOP_API}/u/acceptContactRequest`
  Axios.put(`${envs.USER_SERVICE_API}/api/user/contacts`, payload, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      if (response.data.status) {
        pushAlert(
          dispatch,
          "success",
          resolveResponseMessage(
            response,
            "That contact request has been accepted.",
          ),
          currentAlertState,
        );
      } else {
        pushResponseAlert(
          dispatch,
          response,
          "We couldn't accept that contact request.",
          currentAlertState,
        );
      }
      setisDisabledByRequest(false);
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't accept that contact request.",
        currentAlertState,
      );
      setisDisabledByRequest(false);
    });
};

const ContactsListInitRequest = (
  page: number,
  range: number,
  override: boolean,
  dispatch: Dispatch<any>,
  setisLoading: any,
  isState: boolean = false,
  search: string | null = null,
) => {
  // `${envs.CHATTERLOOP_API}/u/getContacts`
  Axios.get(
    `${envs.USER_SERVICE_API}/api/user/contacts?page=${page}&page_size=${range}`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
      params: {
        search,
      },
    },
  )
    .then((response) => {
      const paginatedContacts: PaginationProp<IContact> = response.data;

      if (isState) {
        if (override) {
          dispatch(paginatedContacts);
        } else {
          dispatch(paginatedContacts);
        }
      } else {
        if (override) {
          dispatch({
            type: SET_CONTACTS_LIST_OVERRIDE,
            payload: {
              contactslist: paginatedContacts,
            },
          });
        } else {
          dispatch({
            type: SET_CONTACTS_LIST,
            payload: {
              contactslist: paginatedContacts,
            },
          });
        }
      }

      setisLoading(false);
    })
    .catch((err) => {
      // Never leave the list spinning. Only a screen waiting on the result
      // (isState - a component's own list) is told why; the store-refresh
      // form is the SSE handler's background top-up, which must not raise an
      // alert every time it misses.
      setisLoading(false);
      if (isState) notifyRequestError(err, "We couldn't load your contacts.");
      else console.log(err);
    });
};

/** The contact picker in the create-group/server/page modals. */
const ContactsListReusableRequest = (dispatch: any, setisLoading: any) => {
  Axios.get(`${envs.USER_SERVICE_API}/api/user/contacts`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
      paginated: "false",
    },
  })
    .then((response) => {
      const bulkResponse: IContact[] = response.data;

      dispatch(bulkResponse);
      setisLoading(false);
    })
    .catch((err) => {
      // It used to leave the picker spinning forever.
      setisLoading(false);
      notifyRequestError(err, "We couldn't load your contacts.");
    });
};

const MESSAGE_NOT_SENT = "Your message wasn't sent. Please try again.";

/**
 * Takes a failed send's optimistic bubbles back out of the thread.
 *
 * A pending message is only ever cleared by the real one arriving (matched on
 * pendingID), which a refused send never produces - so without this the
 * bubble sat there "sending" forever, over a message the server had already
 * turned down.
 */
const dropPendingMessages = (pendingIDs: string[]) => {
  const current: any[] = (store.getState() as any).pendingmessageslist ?? [];
  store.dispatch({
    type: SET_PENDING_MESSAGES_LIST,
    payload: {
      pendingmessageslist: current.filter(
        (pending: any) => !pendingIDs.includes(pending.pendingID),
      ),
    },
  });
};

/** Resolves true once the server accepted the message. Reports a refusal. */
const SendMessageRequest = (params: any): Promise<boolean> => {
  const payload = params;
  const encodedPayload = sign(payload, envs.SECRET);

  return Axios.post(
    `${envs.CHATTERLOOP_API}/u/sendMessage`,
    {
      token: encodedPayload,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) return true;
      dropPendingMessages([params.pendingID]);
      notifyResponseFailure(response, MESSAGE_NOT_SENT);
      return false;
    })
    .catch((err) => {
      dropPendingMessages([params.pendingID]);
      notifyRequestError(err, MESSAGE_NOT_SENT);
      return false;
    });
};

/** One destination for "Send in message". */
export type SendPostTarget =
  | { kind: "entity"; id: string } // a person or page - a chat is opened if needed
  | { kind: "conversation"; id: string }; // a group chat or server channel

export interface SendPostTargets {
  direct: {
    entity_id: string;
    type: string;
    display_name: string;
    handle: string;
    profile: string | null;
  }[];
  groups: {
    conversation_id: string;
    display_name: string;
    profile: string | null;
  }[];
  channels: {
    conversation_id: string;
    display_name: string;
    server_name: string;
    server_profile: string | null;
  }[];
}

/**
 * Who "Send in message" can reach, filtered by `q`: people and pages (anyone
 * matching - not only existing chats), your group chats, and the server
 * channels you are in (server: /u/sendPostTargets).
 */
const GetSendPostTargetsRequest = async (q: string): Promise<SendPostTargets> =>
  Axios.get(`${envs.CHATTERLOOP_API}/u/sendPostTargets`, {
    params: { q },
    headers: { "x-access-token": localStorage.getItem("authtoken") },
  })
    .then((response) => {
      if (!response.data.status) throw new Error(response.data.message);
      return response.data.result;
    })
    .catch((err) => {
      throw toRequestError(err);
    });

/**
 * "Send in message": a post to up to 10 destinations, each as a message whose
 * replyingTo is {type: "post", id} (server: /u/sendPost). A person or page
 * gets a chat opened for them if there is none yet, the same way /m/crtc does.
 * Resolves the outcome per destination; rejects only when the whole request
 * fails.
 */
const SendPostRequest = async (params: {
  postID?: string;
  sharedEvent?: import("@/app/calendar/calendarApi").EventShareReference;
  targets: SendPostTarget[];
  content?: string;
}): Promise<{
  sent: number;
  results: (SendPostTarget & { status: boolean; message?: string })[];
}> => {
  const encodedPayload = sign(params, envs.SECRET);

  return Axios.post(
    `${envs.CHATTERLOOP_API}/u/sendPost`,
    { token: encodedPayload },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => response.data.result)
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const SendEphemeralReplyRequest = async (params: {
  authorEntityId: string;
  kind: "moment" | "thought";
  postId: string;
  content: string;
}) => {
  const conversationID = await CreateInitialConversation(params.authorEntityId);
  if (!conversationID) {
    throw new Error("We couldn't open your chat with them.");
  }
  return Axios.post(
    `${envs.CHATTERLOOP_API}/u/sendMessage`,
    {
      token: sign(
        {
          conversationID,
          pendingID: `reply_${Date.now()}`,
          receivers: [],
          content: params.content,
          isReply: true,
          replyingTo: { type: params.kind, id: params.postId },
          messageType: "text",
          conversationType: "single",
        },
        envs.SECRET,
      ),
    },
    { headers: { "x-access-token": localStorage.getItem("authtoken") } },
  )
    .then((response) => {
      if (!response.data.status) throw new Error(response.data.message);
      return conversationID as string;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

/**
 * One text message into a chat, resolving once the server has stored it.
 * SendMessageRequest fires and forgets, because the conversation screen has
 * already drawn the pending bubble; "New message" has no bubble to fall back
 * on, so it needs to know whether each send went through.
 */
const SendTextMessageRequest = async (params: {
  conversationID: string;
  conversationType: string;
  content: string;
}) =>
  Axios.post(
    `${envs.CHATTERLOOP_API}/u/sendMessage`,
    {
      token: sign(
        {
          conversationID: params.conversationID,
          pendingID: `new_${Date.now()}`,
          receivers: [],
          content: params.content,
          isReply: false,
          replyingTo: "",
          messageType: "text",
          conversationType: params.conversationType,
        },
        envs.SECRET,
      ),
    },
    { headers: { "x-access-token": localStorage.getItem("authtoken") } },
  )
    .then((response) => {
      if (!response.data.status) throw new Error(response.data.message);
    })
    .catch((err) => {
      throw toRequestError(err);
    });

const SendFilesRequest = async (params: {
  conversationID: string;
  isReply: boolean;
  replyingTo: string | null;
  conversationType: string | undefined;
  files: { file: File; pendingID: string }[];
  /** "voice_note" for a recorded voice message; everything else is "message". */
  purpose?: "message" | "voice_note";
}) => {
  // Reports its own failure rather than throwing: every caller fires it and
  // moves on, so a rejection here was an unhandled one, and the files'
  // pending bubbles stayed "sending" forever.
  const pendingIDs = params.files.map((f) => f.pendingID);
  const FILES_NOT_SENT =
    params.files.length === 1
      ? "Your file wasn't sent. Please try again."
      : "Your files weren't sent. Please try again.";

  try {
    // The bytes go straight to storage - each pending bubble shows its own
    // progress (useUploadProgress keyed by pendingID) - and only then does the
    // server turn each upload into a message, under the id it reserved.
    const uploaded = await uploadFiles({
      purpose: params.purpose || "message",
      files: params.files.map((f) => f.file),
      context: { conversationID: params.conversationID },
      progressKeys: pendingIDs,
    });

    const response = await Axios.post(
      `${envs.CHATTERLOOP_API}/u/sendFiles`,
      {
        conversationID: params.conversationID,
        uploadIDs: uploaded.map((u) => u.uploadID),
        pendingIDs,
        isReply: !!params.isReply,
        replyingTo: params.replyingTo || "",
        conversationType: params.conversationType || "",
      },
      { headers: { "x-access-token": localStorage.getItem("authtoken") } },
    );
    if (response.data?.status === false) {
      dropPendingMessages(pendingIDs);
      notifyResponseFailure(response, FILES_NOT_SENT);
      return false;
    }
    return response;
  } catch (err) {
    dropPendingMessages(pendingIDs);
    notifyRequestError(
      err instanceof UploadError ? uploadRequestError(err) : err,
      FILES_NOT_SENT,
    );
    return false;
  }
};

const ManualInitConversationListRequest = async (
  page: number,
  range: number,
) => {
  return await Axios.get(`${envs.CHATTERLOOP_API}/m/archives`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
      page: page,
      range: range,
    },
  })
    .then((response) => {
      if (response.data.status) {
        return response.data;
      }
    })
    .catch((err) => {
      console.log(err);
    });
};

const InitConversationListRequest = async (page: number, range: number) => {
  const authtoken = localStorage.getItem("authtoken");
  const decodedtoken: any = authtoken ? jwtDecode(authtoken) : null;
  const entityID = decodedtoken ? decodedtoken.entity : null;
  let type = "common";

  await getSettings(entityID)
    .then((value) => {
      if (value) {
        if (value.messages && value.messages.type) {
          type = value.messages.type;
          return;
        }

        type = "common";
      } else {
        type = "common";
      }
    })
    .catch((err) => {
      console.log(err);
    });

  return await Axios.get(`${envs.CHATTERLOOP_API}/m/conversations`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
      type,
      page: page,
      range: range,
    },
  })
    .then((response) => {
      if (response.data.status) {
        return response.data.result;
      }
    })
    .catch((err) => {
      console.log(err);
    });
};

const InitConversationInfoRequest = async (conversationID: string) => {
  // No internal catch - the caller needs to know when this fails (e.g. a
  // 403 for a conversation it isn't a participant of) instead of silently
  // resolving to undefined, which previously left ConversationV2 stuck on
  // its loading spinner forever with no error surfaced.
  return Axios.get(`${envs.CHATTERLOOP_API}/m/conversation/${conversationID}`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  }).then((response) => {
    if (response.data.status) {
      return response.data.result;
    }
    return Promise.reject(
      friendlyError(
        resolveResponseMessage(response, "We couldn't open that conversation."),
      ),
    );
  });
};

/**
 * The "/command" menu for one conversation.
 *
 * Built server-side from whoever is in the room, so a bot removed from the
 * conversation takes its commands out of the menu and one added brings its
 * own in. Nothing is cached here for the same reason.
 *
 * An empty list on any failure, UNLIKE InitConversationInfoRequest above: a
 * composer with no menu is a composer where commands must be typed in full,
 * which is how it worked before this existed - not a reason to show an error
 * over the message thread.
 */
const ConversationCommandsRequest = async (
  conversationID: string,
): Promise<ChatCommand[]> => {
  if (!conversationID) return [];
  return Axios.get(
    `${envs.CHATTERLOOP_API}/m/conversation/${conversationID}/commands`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data?.status && Array.isArray(response.data.commands)) {
        return response.data.commands as ChatCommand[];
      }
      return [];
    })
    .catch(() => []);
};

const InitConversationListV1Request = async (page: number, range: number) => {
  const authtoken = localStorage.getItem("authtoken");
  const decodedtoken: any = authtoken ? jwtDecode(authtoken) : null;
  const entityID = decodedtoken ? decodedtoken.entity : null;
  let type = "common";

  await getSettings(entityID)
    .then((value) => {
      if (value) {
        if (value.messages && value.messages.type) {
          type = value.messages.type;
          return;
        }

        type = "common";
      } else {
        type = "common";
      }
    })
    .catch((err) => {
      console.log(err);
    });

  return await Axios.get(`${envs.CHATTERLOOP_API}/u/initConversationList`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
      type,
      page: page,
      range: range,
    },
  })
    .then((response) => {
      if (response.data.status) {
        const decodedResult: any = jwt_decode(response.data.result);

        // console.log(decodedResult.conversationslist)
        return decodedResult;
      }
    })
    .catch((err) => {
      console.log(err);
    });
};

const SeenMessageRequest = async (params: any) => {
  const payload = params;
  const range = params.range;
  const encodedParams = sign(payload, envs.SECRET);

  return await Axios.post(
    `${envs.CHATTERLOOP_API}/u/seenNewMessages`,
    {
      token: encodedParams,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
        range: range || 20,
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        return response.data;
      } else {
        return 0;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const InitConversationRequest = (
  params: any,
  dispatch: Dispatch<any>,
  settotalMessages: any,
  setisLoading: any,
  scrollBottom: any,
  onError: (() => void) | null = null,
) => {
  const conversationID = params.conversationID;
  const page = params.page;
  const range = params.range;
  // const receivers = params.receivers

  Axios.get(`${envs.CHATTERLOOP_API}/u/initConversation/${conversationID}`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
      page: page || 1,
      range: range || 20,
    },
  })
    .then((response) => {
      if (response.data.status) {
        const decodedResult: any = jwt_decode(response.data.result);
        setisLoading(false);
        dispatch((prev: any) => {
          const combinedList = [...decodedResult.messages.reverse(), ...prev];
          const uniqueById = combinedList.filter(
            (obj, index, self) =>
              index === self.findIndex((t) => t._id === obj._id),
          );
          const sortedPostsDesc = uniqueById.sort(compareMessagesDesc);
          return sortedPostsDesc;
        });
        // dispatch(decodedResult.messages.reverse());
        settotalMessages(decodedResult.total);
        scrollBottom();

        // setTimeout(() => {
        //     dispatch(decodedResult.messages)
        //     scrollBottom()
        // },100)
      }
    })
    .catch((err) => {
      if (onError) {
        onError();
      }
      console.log(err);
    });

  // SeenMessageRequest(conversationID, receivers).then(() => {

  // }).catch((err) => {
  //     console.log(err)
  // })
};

/**
 * The shared shape of the three "create a realm from a modal" requests - a
 * group chat, a server, a channel. Closes the modal on success; on a refusal
 * or a failure, says why and resolves false so the modal can stop its
 * spinner. They used to do neither, which left the modal loading forever.
 */
const createFromModal = (
  path: string,
  params: any,
  setModalOpen: (open: boolean) => void,
  failedMessage: string,
): Promise<boolean> =>
  Axios.post(
    `${envs.CHATTERLOOP_API}${path}`,
    {
      token: sign(params, envs.SECRET),
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        setModalOpen(false);
        return true;
      }
      notifyResponseFailure(response, failedMessage);
      return false;
    })
    .catch((err) => {
      notifyRequestError(err, failedMessage);
      return false;
    });

const CreateGroupChatRequest = (params: any, setisCreateGCToggle: any) =>
  createFromModal(
    "/u/createContactGroupChat",
    params,
    setisCreateGCToggle,
    "We couldn't create that group chat.",
  );

const CreateServerRequest = (params: any, setisCreateGCToggle: any) =>
  createFromModal(
    "/u/createserver",
    params,
    setisCreateGCToggle,
    "We couldn't create that server.",
  );

const CreateConferenceRequest = async (params: any) => {
  const payload = params;
  const encodedPayload = sign(payload, envs.SECRET);

  return await Axios.post(
    `${envs.CHATTERLOOP_API}/u/createconference`,
    {
      token: encodedPayload,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const CreateRealmInviteRequest = async (params: any) => {
  return await Axios.post(
    `${envs.USER_SERVICE_API}/api/realm/invites`,
    params,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => response.data)
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const GetRealmInviteRequest = async (params: any) => {
  return await Axios.get(`${envs.USER_SERVICE_API}/api/realm/invites`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
    params,
  })
    .then((response) => response.data)
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const UpdateRealmInviteRequest = async (params: any) => {
  return await Axios.patch(
    `${envs.USER_SERVICE_API}/api/realm/invites`,
    params,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => response.data)
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const CallRequest = async (params: any) => {
  const payload = params;
  const encodedPayload = sign(payload, envs.SECRET);

  return await Axios.post(
    `${envs.CHATTERLOOP_API}/u/call`,
    {
      token: encodedPayload,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        //action if needed
        return true;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const VoiceRequest = async (params: any) => {
  const payload = params;

  return await Axios.post(
    `${envs.CHATTERLOOP_API}/u/notify-voice-join`,
    payload,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        //action if needed
        return true;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const ActiveContactsRequest = (dispatch: Dispatch<any>) => {
  Axios.get(`${envs.CHATTERLOOP_API}/u/activecontacts`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      if (response.data.status) {
        dispatch({
          type: SET_ACTIVE_USERS_LIST,
          payload: {
            activeuserslist: response.data.result,
          },
        });
      }
    })
    .catch((err) => {
      console.log(err);
    });
};

const RejectCallRequest = (params: any) => {
  const payload = params;
  const encodedPayload = sign(payload, envs.SECRET);

  Axios.post(
    `${envs.CHATTERLOOP_API}/u/rejectcall`,
    {
      token: encodedPayload,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((_) => {
      //action when needed if success
    })
    .catch((err) => {
      console.log(err);
    });
};

const EndCallRequest = (params: any) => {
  const payload = params;
  const encodedPayload = sign(payload, envs.SECRET);

  Axios.post(
    `${envs.CHATTERLOOP_API}/u/endcall`,
    {
      token: encodedPayload,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((_) => {
      //action when needed if success
    })
    .catch((err) => {
      console.log(err);
    });
};

const GetProfileInfo = async (params: any, query?: any) => {
  const userID = params.userID;

  // `${envs.CHATTERLOOP_API}/p/userinfo/${userID}`
  return await Axios.get(`${envs.USER_SERVICE_API}/api/user/auth/${userID}/`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
    params: query,
  })
    .then((response: any) => {
      return response;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const CreatePostRequest = async (payload: any) => {
  const rawpayload = payload;
  const encodedPayload = sign(rawpayload, envs.SECRET);

  return await Axios.post(
    `${envs.CHATTERLOOP_API}/posts/createpost`,
    {
      token: encodedPayload,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

/// What an upload is FOR. Stored on the file record (uploadedfiles.action)
/// rather than used for routing - this one endpoint serves avatars, covers,
/// post media and diary attachments alike.
export type UploadAction = "profile" | "cover_photo" | "post" | "entry";

// What each UploadAction counts against in the server's upload limits.
const ACTION_FEATURE: Record<UploadAction, UploadFeature> = {
  post: "post_media",
  entry: "diary",
  profile: "avatar",
  cover_photo: "cover",
};

/** An UploadError in the shape the request helpers describe and alert on. */
const uploadRequestError = (err: any) =>
  err instanceof UploadError
    ? toRequestError(
        { response: { status: err.status, data: { message: err.message } } },
        err.message,
      )
    : toRequestError(err);

/**
 * Uploads straight to storage (reusables/hooks/mediaUpload.ts) and answers in
 * the shape /posts/upload always did - { data: { status, result: [{ fileID,
 * fileName, fileType, fileDetails: { data } }] } } - so its callers didn't
 * have to change.
 */
const UploadMediaRequest = async (
  files: { file: File; caption?: string; referenceMediaType?: string }[],
  action: UploadAction,
  onProgress?: (fraction: number) => void,
  context?: { community_entity_id: string; is_anonymous: boolean },
  token?: string,
) => {
  try {
    const uploaded = await uploadFiles({
      context,
      token,
      purpose: ACTION_FEATURE[action],
      files: files.map((f) => f.file),
      onProgress,
    });
    return {
      data: {
        status: true,
        result: uploaded.map((u: UploadedFile, i: number) => ({
          fileID: u.uploadID,
          fileName: u.name,
          fileType: u.mime,
          fileDetails: { data: u.fileUrl },
          caption: files[i]?.caption || "",
          size: u.size,
        })),
      },
    };
  } catch (err) {
    throw uploadRequestError(err);
  }
};

const GetPostRequest = async (params: any, archive?: boolean) => {
  const current_user_id = params.current_user_id;
  const userID = params.userID;
  const page = params.page;
  const range = params.range;

  const viewCache = await getAllViewCache(current_user_id);

  return await Axios.post(
    `${envs.USER_SERVICE_API}/api/newsfeed/profile/${userID}/?page=${page}&page_size=${range}`,
    {
      viewcache: viewCache,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
      params: {
        archive: archive,
      },
    },
  )
    .then((response) => {
      clearViewPosts();
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const DeleteMessageRequest = async (params: any) => {
  const encodedParams = sign(params, envs.SECRET);

  return await Axios.post(
    `${envs.CHATTERLOOP_API}/m/deletemessage`,
    {
      token: encodedParams,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const ReactToMessageRequest = async (params: any) => {
  const encodedParams = sign(params, envs.SECRET);

  return await Axios.post(
    `${envs.CHATTERLOOP_API}/m/addreaction`,
    {
      token: encodedParams,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

// Sets the acting entity's reaction on a message: pass an emoji to add or
// change it, or `emoji: null` to remove. The server pulls the existing one
// first, so changing never leaves two. Keyed on the JWT's entity id, so no
// id is sent and you can only ever affect your own reaction.
const SetMessageReactionRequest = async (params: any) => {
  const encodedParams = sign(params, envs.SECRET);

  return await Axios.post(
    `${envs.CHATTERLOOP_API}/m/v2/setreaction`,
    {
      token: encodedParams,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  ).then((response) => {
    return response;
  });
};

const ConversationInfoRequest = async (params: any) => {
  const conversationID = params.conversationID;
  const type = params.type;

  return await Axios.get(
    `${envs.CHATTERLOOP_API}/m/conversationinfo/${conversationID}/${type}`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        const decodedResult: any = jwt_decode(response.data.result);
        return decodedResult?.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

/**
 * One page of the files shared in a conversation - the info modal's Photos /
 * Videos / Audio / Files tabs. Separate from ConversationInfoRequest on
 * purpose: the list can be long, so it is only fetched when the modal is
 * actually opened, and then a page at a time.
 *
 * `cursor` is the previous page's `nextCursor`; a null `nextCursor` back
 * means there is nothing older. Throws on failure so the tab can say so
 * instead of showing an empty list.
 */
const ConversationFilesRequest = async (params: {
  conversationID: string;
  type: string;
  kinds: ConversationFileKind[];
  cursor?: string | null;
  limit?: number;
}): Promise<ConversationFilesPage> => {
  return Axios.get(
    `${envs.CHATTERLOOP_API}/m/conversationfiles/${params.conversationID}/${params.type}`,
    {
      params: {
        types: params.kinds.join(","),
        limit: params.limit,
        cursor: params.cursor || undefined,
      },
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (!response.data?.status) {
        throw new Error(
          response.data?.message || "Cannot load conversation files",
        );
      }
      return {
        items: Array.isArray(response.data.items) ? response.data.items : [],
        nextCursor: response.data.nextCursor || null,
      };
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const IsTypingBroadcastRequest = (payload: any) => {
  const encodedPayload = sign(payload, envs.SECRET);

  Axios.post(
    `${envs.CHATTERLOOP_API}/m/istypingbroadcast`,
    {
      token: encodedPayload,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        // OK
      }
    })
    .catch((err) => {
      console.log(err);
    });
};

/**
 * "I am typing a comment on this post."
 *
 * The comment-section twin of IsTypingBroadcastRequest above, and deliberately
 * the same fire-and-forget shape - nothing is stored and nothing is retried,
 * because a typing ping that arrives late is worse than one that never
 * arrives. It differs in who it reaches: that one names its recipients from a
 * conversation's member list, this one publishes to the post's own channel and
 * reaches whoever has the post open.
 *
 * `parent_id` says WHICH box - null for the post's main comment box, or a
 * top-level comment's id for that comment's reply box - so the indicator lands
 * where the reply will, rather than at the foot of the section where it says
 * nothing about which thread is being answered.
 *
 * Unsigned, unlike the messenger's: the server takes the post id from the body
 * and the typer from the auth token, so there is nothing for a signed payload
 * to protect.
 */
const CommentTypingBroadcastRequest = (
  post_id: string,
  parent_id: string | null,
  is_anonymous?: boolean,
) => {
  Axios.post(
    `${envs.CHATTERLOOP_API}/posts/commenttypingbroadcast`,
    {
      post_id,
      parent_id,
      ...(typeof is_anonymous === "boolean" ? { is_anonymous } : {}),
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  ).catch((err) => {
    // A missed typing ping is a missing three dots, never a reason to
    // interrupt someone mid-comment.
    console.log(err);
  });
};

const AddNewMemberRequest = async (payload: any) => {
  const encodedPayload = sign(payload, envs.SECRET);

  return await Axios.post(
    `${envs.CHATTERLOOP_API}/m/addnewmember`,
    {
      token: encodedPayload,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response;
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const InitServerListRequest = async () => {
  return await Axios.get(`${envs.CHATTERLOOP_API}/s/initserverlist`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      if (response.data.status) {
        const decodedResult: any = jwt_decode(response.data.result);
        return decodedResult.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const InitServerConversationRequest = async (params: any) => {
  const conversationID = params.conversationID;
  const serverID = params.serverID;

  return await Axios.get(
    `${envs.CHATTERLOOP_API}/s/initserversetup/${serverID}/${conversationID}`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        const decodedResult: any = jwt_decode(response.data.result);
        return decodedResult.conversationslist;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const InitServerChannelsRequest = async (params: any) => {
  const serverID = params.serverID;

  return await Axios.get(
    `${envs.CHATTERLOOP_API}/s/initserverchannels/${serverID}`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        const decodedResult: any = jwt_decode(response.data.result);
        return decodedResult.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const AddNewMemberToServer = async (payload: any) => {
  const encodedParams = sign(payload, envs.SECRET);

  return await Axios.post(
    `${envs.CHATTERLOOP_API}/s/addnewmembertoserver`,
    {
      token: encodedParams,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

// A member without realm.channel.create is refused with a 403 and a readable
// reason, which createFromModal now shows - it used to be swallowed here and
// the modal spun forever.
const CreateChannelRequest = (payloadprop: any, setisCreateGCToggle: any) =>
  createFromModal(
    "/u/createchannel",
    payloadprop,
    setisCreateGCToggle,
    "We couldn't create that channel.",
  );

const GetMembersListInServer = (
  serverID: string,
  dispatch: any,
  setisLoading: any,
) => {
  Axios.get(`${envs.CHATTERLOOP_API}/s/getservermembers/${serverID}`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      if (response.data.status) {
        const decodedResult: any = jwt_decode(response.data.result);

        dispatch(
          decodedResult.members.map((mp: any) => ({
            ...mp,
            userID: mp.username,
          })),
        );
        setisLoading(false);
      } else {
        /* empty */
      }
    })
    .catch((err) => {
      console.log(err);
    });
};

const GetFeedRequest = async ({ current_user_id, cursor, range, signal }: {
  current_user_id: string;
  cursor: string | null;
  range: number;
  signal: AbortSignal;
}) => {
  const token = localStorage.getItem("authtoken");
  const viewCache = await getAllViewCache(current_user_id);

  return await Axios.post<{ next: string | null; results: IPost[] }>(
    `${envs.USER_SERVICE_API}/api/newsfeed/default/`,
    {
      viewcache: viewCache,
    },
    {
      params: { pagination: "cursor", page_size: range, cursor },
      signal,
      headers: {
        "x-access-token": token,
      },
    },
  )
    .then((response) => {
      if (Array.isArray(viewCache) && viewCache.length) void clearViewPosts();
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const GetFeedEmojisRequest = async () => {
  return await Axios.get(`${envs.USER_SERVICE_API}/api/newsfeed/emojis`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const GetPostPreviewRequest = async (params: any) => {
  const postID = params.postID;

  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/newsfeed/preview/${postID}/`,
    {
      headers: {
        "x-access-token": params.token ?? localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

interface ReactionRequestOptions {
  emoji_id: string;
  method: "POST" | "PUT" | "DELETE";
  /** Omitted while changing only an emoji, preserving the stored identity. */
  is_anonymous?: boolean;
}

const ReactionSaveRequest = async (
  params: ReactionRequestOptions & { post_id: string },
) => {
  const post_id = params.post_id;
  const emoji_id = params.emoji_id;
  const method = params.method;

  return await Axios({
    url: `${envs.USER_SERVICE_API}/api/newsfeed/reaction`,
    method: method,
    data: {
      post_id,
      emoji_id,
      ...(typeof params.is_anonymous === "boolean"
        ? { is_anonymous: params.is_anonymous }
        : {}),
    },
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

// Comment reactions - ReactionSaveRequest one level down. Same `method`
// switch (POST adds, PUT changes the emoji, DELETE removes) against the
// comment_reaction route, so PostEmojis drives either kind unchanged.
const CommentReactionSaveRequest = async (
  params: ReactionRequestOptions & { comment_id: string },
) => {
  const comment_id = params.comment_id;
  const emoji_id = params.emoji_id;
  const method = params.method;

  return await Axios({
    url: `${envs.USER_SERVICE_API}/api/newsfeed/comment_reaction`,
    method: method,
    data: {
      comment_id,
      emoji_id,
      ...(typeof params.is_anonymous === "boolean"
        ? { is_anonymous: params.is_anonymous }
        : {}),
    },
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const GetCommentReactionTotalRequest = async (comment_id: string) => {
  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/newsfeed/comment_total_reactions/${comment_id}/`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const GetReactionTotalRequest = async (post_id: string) => {
  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/newsfeed/total_reactions/${post_id}/`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const GetCommentsRequest = async (
  post_id: string,
  parent_id: string | null,
  page: number = 1,
  range: number = 20,
) => {
  const url = parent_id
    ? `${envs.USER_SERVICE_API}/api/newsfeed/comments?post_id=${post_id}&parent_id=${parent_id}&page=${page}&page_size=${range}`
    : `${envs.USER_SERVICE_API}/api/newsfeed/comments?post_id=${post_id}&page=${page}&page_size=${range}`;
  return await Axios.get(url, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const SaveCommentRequest = async (
  post_id: string,
  parent_id: string | null,
  new_comment: string,
  new_attachment: string | null,
  is_anonymous?: boolean,
) => {
  const payload = {
    post_id,
    parent_id,
    new_comment,
    new_attachment,
    ...(typeof is_anonymous === "boolean" ? { is_anonymous } : {}),
  };
  return await Axios.post(
    `${envs.USER_SERVICE_API}/api/newsfeed/comments`,
    removeNullsFromObject(payload),
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

// Soft-deletes a comment (sets deleted_at/deleted_by server-side). Ownership
// is enforced by the backend's assert_owns, so this cannot delete someone
// else's comment even if a comment_id is guessed.
const DeleteCommentRequest = async (comment_id: string) => {
  return await Axios.delete(`${envs.USER_SERVICE_API}/api/newsfeed/comments`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
    data: { comment_id },
  }).then((response) => {
    return response.data;
  });
};

const GetLinkPreviewRequest = async (
  payload: { url?: string; text?: string; force_refresh?: boolean },
  signal?: AbortSignal,
) => {
  return await Axios.post(
    `${envs.USER_SERVICE_API}/api/newsfeed/link-preview`,
    payload,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
      signal,
    },
  )
    .then((response) => response.data)
    .catch((err) => {
      throw toRequestError(err);
    });
};

const PublicServersListRequest = async () => {
  return await Axios.get(`${envs.CHATTERLOOP_API}/s/publicservers`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      if (response.data.status) {
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const LottieJSONRequest = async (url: string) => {
  return await Axios.get(url)
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const GetDiaryTotalRequest = async () => {
  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/diary/total/`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const GetMoodListRequest = async (params: any) => {
  const range = params.range;
  const page = params.page;

  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/diary/moods/?page=${page}&page_size=${range}`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const GetTagsListRequest = async (params: any) => {
  const search = params.search;
  const range = params.range;
  const page = params.page;

  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/diary/tags/?search=${search}&page=${page}&page_size=${range}`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const GetUserEntriesRequest = async (params: any) => {
  const range = params.range;
  const page = params.page;

  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/diary/entries/?page=${page}&page_size=${range}`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const PostNewEntryRequest = async (payload: INewEntry) => {
  return await Axios.post(
    `${envs.USER_SERVICE_API}/api/diary/entry/`,
    payload,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const GetEntryRequest = async (entry_id: string) => {
  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/diary/entry/${entry_id}`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const BroadcastCoordinatesRequest = async (payload: any) => {
  return await Axios.post(
    `${envs.CHATTERLOOP_API}/u/coordinatesbroadcast`,
    payload,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        //action if needed
        return true;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const SnapCoordinatesOpenRoute = async (payload: any) => {
  return await Axios.post(
    `${envs.OPEN_ROUTE_API}/v2/snap/driving-car`,
    payload,
    {
      headers: {
        Accept:
          "application/json, application/geo+json, application/gpx+xml, img/png; charset=utf-8",
        Authorization: envs.OPEN_ROUTE_API_KEY,
        "Content-Type": "application/json; charset=utf-8",
      },
    },
  )
    .then((response) => {
      return response;
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const JoinRoomRequest = async (payload: any) => {
  return await Axios.post(`${envs.CHATTERLOOP_API}/webrtc/join-room`, payload, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      if (response.data.status) {
        //action if needed
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const CreateTransportRequest = async (payload: any) => {
  return await Axios.post(
    `${envs.CHATTERLOOP_API}/webrtc/create-transport`,
    payload,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        //action if needed
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const TransportConnectRequest = async (payload: any) => {
  return await Axios.post(
    `${envs.CHATTERLOOP_API}/webrtc/transport-connect`,
    payload,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        //action if needed
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const GetEncodingsRequest = async () => {
  return await Axios.get(`${envs.CHATTERLOOP_API}/webrtc/encodings`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      if (response.data.status) {
        return response.data;
      } else {
        return null;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const TransportProduceRequest = async (payload: any) => {
  return await Axios.post(`${envs.CHATTERLOOP_API}/webrtc/produce`, payload, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      if (response.data.status) {
        //action if needed
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const ConsumeRequest = async (payload: any) => {
  return await Axios.post(`${envs.CHATTERLOOP_API}/webrtc/consume`, payload, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      if (response.data.status) {
        //action if needed
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const CloseProducerRequest = async (payload: any) => {
  return await Axios.post(
    `${envs.CHATTERLOOP_API}/webrtc/close-producer`,
    payload,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const LeaveRoomRequest = async (payload: any) => {
  return await Axios.post(
    `${envs.CHATTERLOOP_API}/webrtc/leave-room`,
    payload,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const ParticipantStatusRequest = async (payload: any) => {
  return await Axios.post(
    `${envs.CHATTERLOOP_API}/webrtc/participant-status`,
    payload,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const CreatePageRequest = async (payload: {
  pageName: string;
  pageDescription: string;
  email: string;
  slug: string;
  otherUsers: any[];
  profile: File;
  cover_photo: File;
}) => {
  const pathError = profilePathError(payload.slug);
  if (pathError)
    throw friendlyError(pathError.message, undefined, pathError.code);
  // Both images go straight to storage first; the page is then created from
  // their upload ids.
  let profile: UploadedFile, cover: UploadedFile;
  try {
    [[profile], [cover]] = await Promise.all([
      uploadFiles({ purpose: "avatar", files: [payload.profile] }),
      uploadFiles({ purpose: "cover", files: [payload.cover_photo] }),
    ]);
  } catch (err) {
    throw uploadRequestError(err);
  }

  return await Axios.post(
    `${envs.CHATTERLOOP_API}/u/createpage`,
    {
      pageName: payload.pageName,
      pageDescription: payload.pageDescription,
      email: payload.email,
      slug: payload.slug,
      otherUsers: payload.otherUsers,
      profileUploadID: profile.uploadID,
      coverUploadID: cover.uploadID,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const FollowRealmRequest = async (payload: any) => {
  return await Axios.post(
    `${envs.USER_SERVICE_API}/api/realm/follow`,
    payload,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const UnfollowRealmRequest = async (payload: any) => {
  return await Axios.delete(`${envs.USER_SERVICE_API}/api/realm/follow`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
    data: payload,
  })
    .then((response) => {
      if (response.data.status) {
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const GetFollowRealmRequest = async (
  page: number,
  range: number,
  type: string,
  search?: string,
) => {
  return await Axios.get(`${envs.USER_SERVICE_API}/api/realm/follow`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
    params: {
      page,
      page_size: range,
      type,
      search,
    },
  })
    .then((response) => {
      if (response.data) {
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const GetMyRealmsRequest = async (
  page: number,
  range: number,
  type: string,
  search?: string,
  signal?: AbortSignal,
) => {
  return await Axios.get(`${envs.USER_SERVICE_API}/api/realm/my-list`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
    params: {
      page,
      page_size: range,
      type,
      search,
    },
    signal,
  })
    .then((response) => {
      if (response.data) {
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      if (!signal?.aborted) console.log(err);
      throw toRequestError(err);
    });
};

const GetTopRealmsRequest = async (
  page: number,
  range: number,
  type: string,
  search?: string | null,
) => {
  return await Axios.get(`${envs.USER_SERVICE_API}/api/realm/top`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
    params: {
      page,
      page_size: range,
      type,
      search,
    },
  })
    .then((response) => {
      if (response.data) {
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

/* ── Moments & Thoughts ─────────────────────────────────────────────────
 * Reads, views and edits: user_service newsfeed/moment_views.py.
 * Creation: Node /posts/moments/create and /posts/thoughts/create (signed
 * payload, like /posts/createpost). Deleting either is DeletePostRequest.
 */

const authHeaders = () => ({
  "x-access-token": localStorage.getItem("authtoken"),
});

const userServiceGet = async <T>(path: string): Promise<T> =>
  Axios.get(`${envs.USER_SERVICE_API}${path}`, { headers: authHeaders() })
    .then((response) => response.data as T)
    .catch((err) => {
      throw toRequestError(err);
    });

const GetMomentTrayRequest = () =>
  userServiceGet<IMomentTray>(`/api/newsfeed/moments/tray/`);

/** Rings for a page of avatars, in one call. Absent = no live moment. */
const GetMomentRingsRequest = async (
  entityIds: string[],
): Promise<Record<string, IMomentRing>> => {
  const ids = [...new Set(entityIds.filter(Boolean))].slice(0, 100);
  if (ids.length === 0) return {};
  const data = await userServiceGet<{ results: Record<string, IMomentRing> }>(
    `/api/newsfeed/moments/status/?entity_ids=${encodeURIComponent(ids.join(","))}`,
  );
  return data.results ?? {};
};

/** One author's live moments, oldest first (play order), each with `seen`. */
const GetEntityMomentsRequest = async (entityId: string): Promise<IPost[]> => {
  const data = await userServiceGet<{ results: IPost[] }>(
    `/api/newsfeed/moments/entity/${entityId}/`,
  );
  return data.results ?? [];
};

const MarkEphemeralSeenRequest = async (
  kind: "moment" | "thought",
  postId: string,
  duration = 0,
) =>
  Axios.post(
    `${envs.USER_SERVICE_API}/api/newsfeed/${kind}s/${postId}/seen/`,
    { duration },
    { headers: authHeaders() },
  ).catch((err) => {
    // A missed "seen" only leaves a ring blue; never worth interrupting over.
    console.log(err);
  });

const GetEphemeralViewersRequest = (
  kind: "moment" | "thought",
  postId: string,
  filter: "all" | "reacted" | "replied" = "all",
  page = 1,
) =>
  userServiceGet<IEphemeralViewers>(
    `/api/newsfeed/${kind}s/${postId}/viewers/?filter=${filter}&page=${page}`,
  );

/** The author changes a moment's audience or its "allow replies". */
const UpdateMomentRequest = async (
  postId: string,
  fields: {
    privacy_status?: EphemeralAudience;
    allow_replies?: boolean;
    /** End it now: it leaves the board and moves to Archives. */
    archive?: boolean;
  },
) =>
  Axios.put(
    `${envs.USER_SERVICE_API}/api/newsfeed/moments/${postId}/`,
    fields,
    {
      headers: authHeaders(),
    },
  )
    .then((response) => response.data)
    .catch((err) => {
      throw toRequestError(err);
    });

const GetMomentArchiveRequest = (page = 1) =>
  userServiceGet<PaginationProp<IPost>>(
    `/api/newsfeed/archive/moments/?page=${page}`,
  );

/**
 * A new moment: ONE uploaded photo/video (`reference`, from
 * UploadMediaRequest) OR one shared post (`sharedPostID`).
 */
const CreateMomentRequest = async (params: {
  reference?: {
    reference: string;
    referenceMediaType: string;
    name?: string;
  } | null;
  sharedPostID?: string | null;
  sharedEvent?: import("@/app/calendar/calendarApi").EventShareReference;
  caption: string;
  privacy: EphemeralAudience;
  allowReplies: boolean;
}): Promise<{ post_id: string; expires_at: string }> =>
  Axios.post(
    `${envs.CHATTERLOOP_API}/posts/moments/create`,
    {
      token: sign(
        {
          content: {
            reference: params.reference ?? undefined,
            sharedPostID: params.sharedPostID ?? undefined,
            sharedEvent: params.sharedEvent,
            data: params.caption,
          },
          privacy: { status: params.privacy },
          allowReplies: params.allowReplies,
        },
        envs.SECRET,
      ),
    },
    { headers: authHeaders() },
  )
    .then((response) => {
      if (!response.data.status) throw new Error(response.data.message);
      return response.data.result;
    })
    .catch((err) => {
      throw toRequestError(err);
    });

const GetThoughtsRailRequest = () =>
  userServiceGet<IThoughtsRail>(`/api/newsfeed/thoughts/rail/`);

/** Live thoughts of these entities, for bubbles over their avatars. */
const GetThoughtsRequest = async (
  entityIds: string[],
): Promise<Record<string, IThought>> => {
  const ids = [...new Set(entityIds.filter(Boolean))].slice(0, 100);
  if (ids.length === 0) return {};
  const data = await userServiceGet<{ results: Record<string, IThought> }>(
    `/api/newsfeed/thoughts/?entity_ids=${encodeURIComponent(ids.join(","))}`,
  );
  return data.results ?? {};
};

/** Your own thought, with `views` - the edit screen's "seen by N". */
const GetOwnThoughtRequest = (postId: string) =>
  userServiceGet<IThought>(`/api/newsfeed/thoughts/${postId}/`);

const CreateThoughtRequest = async (params: {
  text: string;
  mood: ThoughtMood | null;
  privacy: EphemeralAudience;
}): Promise<{ post_id: string; expires_at: string }> =>
  Axios.post(
    `${envs.CHATTERLOOP_API}/posts/thoughts/create`,
    {
      token: sign(
        {
          content: { text: params.text, mood: params.mood },
          privacy: { status: params.privacy },
        },
        envs.SECRET,
      ),
    },
    { headers: authHeaders() },
  )
    .then((response) => {
      if (!response.data.status) throw new Error(response.data.message);
      return response.data.result;
    })
    .catch((err) => {
      throw toRequestError(err);
    });

/** Edits a thought IN PLACE - its timer and views stay. */
const UpdateThoughtRequest = async (
  postId: string,
  fields: {
    text?: string;
    mood?: ThoughtMood | null;
    privacy_status?: EphemeralAudience;
  },
): Promise<IThought> =>
  Axios.put(
    `${envs.USER_SERVICE_API}/api/newsfeed/thoughts/${postId}/`,
    fields,
    {
      headers: authHeaders(),
    },
  )
    .then((response) => response.data)
    .catch((err) => {
      throw toRequestError(err);
    });

const DeletePostRequest = async (post_ids: string[]) => {
  return await Axios.delete(`${envs.USER_SERVICE_API}/api/newsfeed/default`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
    data: {
      post_ids,
    },
  })
    .then((response) => {
      clearViewPosts();
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const UpdatePostRequest = async (
  post_id: string,
  fields: any,
  token?: string,
) => {
  return await Axios.put(
    `${envs.USER_SERVICE_API}/api/newsfeed/default`,
    {
      post_id,
      fields,
    },
    {
      headers: {
        "x-access-token": token ?? localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      clearViewPosts();
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const SavePostRequest = async (post_id: string) => {
  return await Axios.post(
    `${envs.USER_SERVICE_API}/api/newsfeed/saves`,
    {
      post_id,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const UnsavePostRequest = async (post_id: string) => {
  return await Axios.delete(`${envs.USER_SERVICE_API}/api/newsfeed/saves`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
    data: {
      post_id,
    },
  })
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

/**
 * Takes one tag off a post - your own (you were tagged) or anyone's (you wrote
 * the post); the server refuses anyone else. Resolves with the tags that
 * remain, in the post's own `tagging` shape.
 */
const RemovePostTagRequest = async (
  post_id: string,
  entity_id: string,
): Promise<ITagging[]> => {
  return await Axios.delete(`${envs.USER_SERVICE_API}/api/newsfeed/tags`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
    data: {
      post_id,
      entity_id,
    },
  })
    .then((response) => response.data.data as ITagging[])
    .catch((err) => {
      throw toRequestError(err);
    });
};

const GetSavedPostsRequest = async (params: any) => {
  const page = params.page;
  const range = params.range;

  return await Axios.get(
    `${envs.USER_SERVICE_API}/api/newsfeed/saves?page=${page}&page_size=${range}`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

const UpdateRealmMediaRequest = async (payload: {
  realm_id: string;
  realm_type: string;
  media_type: "profile" | "cover_photo";
  image: File;
  caption?: string;
  uploadID?: string;
  onUploaded?: (uploadID: string) => void;
}) => {
  // The image goes straight to storage, uploaded for this realm; the realm
  // is then pointed at it by upload id.
  let uploadID = payload.uploadID;
  if (!uploadID) {
    try {
      const [uploaded] = await uploadFiles({
        purpose: payload.media_type === "profile" ? "avatar" : "cover",
        files: [payload.image],
        context: { realmID: payload.realm_id },
      });
      uploadID = uploaded.uploadID;
      payload.onUploaded?.(uploadID);
    } catch (err) {
      throw uploadRequestError(err);
    }
  }

  return await Axios.post(
    `${envs.CHATTERLOOP_API}/realms/upload-media`,
    {
      realm_id: payload.realm_id,
      media_type: payload.media_type,
      uploadID,
      ...(payload.caption !== undefined ? { caption: payload.caption } : {}),
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    // The body either way, so a refusal's `message` reaches the caller -
    // returning `false` for one threw that reason away. Callers check
    // `.status`.
    .then((response) => response.data)
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

/**
 * Tag on the RequestError UpdateRealmRequest throws for a slug collision, so
 * the Details form can mark the field rather than string-match the copy.
 */
export const SLUG_TAKEN = "SLUG_TAKEN";

const UpdateRealmRequest = async (realm_id: string, fields: any) => {
  const pathError = profilePathError(fields.slug);
  if (pathError)
    throw friendlyError(pathError.message, undefined, pathError.code);
  return await Axios.put(
    `${envs.USER_SERVICE_API}/api/realm/my-list`,
    {
      realm_id,
      fields,
    },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data) {
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);

      // Postgres surfaces the slug uniqueness constraint as a raw "duplicate
      // key" string, which toRequestError deliberately refuses to show - so
      // name the actual conflict here, before it gets filtered. `data` is only
      // a string on the 500 path, hence the coercion rather than .includes()
      // straight off it.
      if (String(err?.response?.data ?? "").includes("duplicate key")) {
        throw friendlyError(
          "That link name is already taken. Try a different one.",
          err,
          SLUG_TAKEN,
        );
      }

      throw toRequestError(err, "We couldn't save those changes.");
    });
};

const GetRealmMembersRequest = async (
  realm_id: string,
  page: number,
  range: number,
  search?: string | null,
) => {
  return await Axios.get(`${envs.USER_SERVICE_API}/api/realm/members`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
    params: {
      realm_id,
      page,
      page_size: range,
      search,
    },
  })
    .then((response) => {
      if (response.data) {
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const GetRealmFollowersRequest = async (
  realm_id: string,
  page: number,
  range: number,
  search?: string | null,
) => {
  return await Axios.get(`${envs.USER_SERVICE_API}/api/realm/realm-followers`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
    params: {
      realm_id,
      page,
      page_size: range,
      search,
    },
  })
    .then((response) => {
      if (response.data) {
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const RemoveRealmFollowersRequest = async (
  realm_id: string,
  follow_id: string,
) => {
  return await Axios.delete(
    `${envs.USER_SERVICE_API}/api/realm/realm-followers`,
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
      data: {
        realm_id,
        follow_id,
      },
    },
  )
    .then((response) => {
      if (response.data) {
        return response.data;
      } else {
        return false;
      }
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const GetRoleDefinitionsRequest = async (realmId?: string): Promise<RoleDefinition[]> => {
  try {
    const { data } = await Axios.get(`${envs.USER_SERVICE_API}/api/entity/roles`, {
      headers: { "x-access-token": localStorage.getItem("authtoken") },
      ...(realmId ? { params: { realm_id: realmId } } : {}),
    });
    if (!data?.status || !Array.isArray(data.result)) throw new Error("Couldn't load roles.");
    return data.result;
  } catch (error) { throw toRequestError(error); }
};

const UpdateMemberRoleRequest = async (
  realm_id: string,
  member_id: any,
  new_role_id: number,
) => {
  return await Axios.put(
    `${envs.CHATTERLOOP_API}/s/update-member-realm-role`,
    { realm_id, member_id, new_role_id },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      throw toRequestError(err);
    });
};

/**
 * Hand the realm to another member: they become owner, the current owner
 * becomes admin. Separate from UpdateMemberRoleRequest, which refuses
 * new_role "owner" because promoting without demoting would leave two.
 */
const TransferRealmOwnershipRequest = async (
  realm_id: string,
  member_id: string,
) => {
  return await Axios.put(
    `${envs.CHATTERLOOP_API}/s/transfer-realm-ownership`,
    { realm_id, member_id },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      // The server refuses this with a 4xx and an explanatory message
      // ("They already own this realm", "Only the realm owner ..."). Those
      // are answers, not transport failures - hand them back in the same
      // { status, message } shape the success path uses so callers can show
      // them instead of swallowing an exception.
      if (err?.response?.data) return err.response.data;
      throw toRequestError(err);
    });
};

const RemoveRealmMemberRequest = async (
  realm_id: string,
  account_ids: string[],
) => {
  return await Axios.delete(`${envs.CHATTERLOOP_API}/realms/remove-user`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
    data: {
      realm_id,
      account_ids,
    },
  })
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      // Leaving/removing is refused with a 400 and a message the user needs
      // to read - most importantly "Transfer ownership to another member
      // before leaving." Throwing here is what made every Leave button look
      // like it did nothing at all for a realm owner, since every caller
      // just console.logs the rejection.
      if (err?.response?.data) return err.response.data;
      throw toRequestError(err);
    });
};

const UpdateChatHistoryRequest = async (payload: any) => {
  return await Axios.post(`${envs.CHATTERLOOP_API}/m/history`, payload, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken"),
    },
  })
    .then((response) => {
      return response.data;
    })
    .catch((err) => {
      console.log(err);
      throw toRequestError(err);
    });
};

const ReconnectStaleCallerSessionRequest = async (
  conversationID: string,
  clientId: string,
  instance: string | null,
) => {
  return await Axios.post(
    `${envs.CHATTERLOOP_API}/webrtc/reconnect`,
    { conversationID, clientId, instance },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken") || "",
      },
    },
  );
};

const CompleteProfileRequest = async (
  params: any,
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  const payload = params;
  return Axios.put(`${envs.USER_SERVICE_API}/api/user/me`, payload, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken") || "",
    },
  })
    .then((response) => {
      if (response.data.status) {
        const userData: ConvertedResponse = convertLoginResponse(
          response.data.data,
        );

        dispatch({
          type: SET_AUTHENTICATION,
          payload: {
            authentication: {
              // Spread the current store state (not just a flat object) -
              // this reducer fully replaces authentication, so omitting
              // this would silently drop active_entity_context/
              // allowed_modules and white-screen the app.
              ...store.getState().authentication,
              auth: true,
              user: {
                userID: userData.id,
                username: userData.username,
                fullName: {
                  firstName: userData.fullname.firstName,
                  middleName: userData.fullname.middleName,
                  lastName: userData.fullname.lastName,
                },
                birthdate: userData.birthdate,
                gender: userData.gender,
                email: userData.email,
                isActivated: userData.isActivated,
                isVerified: userData.isVerified,
                isPrivate: userData.isPrivate,
                isComplete: userData.isComplete,
                pendingConsents: userData.pendingConsents,
                entity_id: userData.entity_id,
                profile: userData.profile,
                coverphoto: userData.coverphoto || "",
              },
            },
          },
        });
      } else {
        pushResponseAlert(
          dispatch,
          response,
          "We couldn't save your profile. Check the details and try again.",
          currentAlertState,
        );
      }
      setisWaitingRequest(false);
      return response.data.status as boolean;
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't save your profile. Check the details and try again.",
        currentAlertState,
      );
      setisWaitingRequest(false);
      return false;
    });
};

const GetCurrentPoliciesRequest = async () => {
  return Axios.get(`${envs.USER_SERVICE_API}/api/user/policies`).then(
    (response) =>
      response.data.status
        ? (response.data.data as {
            document_type: string;
            version: string;
            content: string;
            document_url: string;
            effective_date: string;
          }[])
        : [],
  );
};

const AcceptPoliciesRequest = async (
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  return Axios.post(
    `${envs.USER_SERVICE_API}/api/user/policies/accept`,
    {},
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken") || "",
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        const userData: ConvertedResponse = convertLoginResponse(
          response.data.data,
        );

        dispatch({
          type: SET_AUTHENTICATION,
          payload: {
            authentication: {
              // Spread the current store state (not just a flat object) -
              // this reducer fully replaces authentication, so omitting
              // this would silently drop active_entity_context/
              // allowed_modules and white-screen the app.
              ...store.getState().authentication,
              auth: true,
              user: {
                userID: userData.id,
                username: userData.username,
                fullName: {
                  firstName: userData.fullname.firstName,
                  middleName: userData.fullname.middleName,
                  lastName: userData.fullname.lastName,
                },
                birthdate: userData.birthdate,
                gender: userData.gender,
                email: userData.email,
                isActivated: userData.isActivated,
                isVerified: userData.isVerified,
                isPrivate: userData.isPrivate,
                isComplete: userData.isComplete,
                pendingConsents: userData.pendingConsents,
                entity_id: userData.entity_id,
                profile: userData.profile,
                coverphoto: userData.coverphoto || "",
              },
            },
          },
        });
      } else {
        pushResponseAlert(
          dispatch,
          response,
          "We couldn't record your acceptance. Please try again.",
          currentAlertState,
        );
      }
      setisWaitingRequest(false);
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't record your acceptance. Please try again.",
        currentAlertState,
      );
      setisWaitingRequest(false);
    });
};

const ExportAccountDataRequest = async (
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  return Axios.get(`${envs.USER_SERVICE_API}/api/user/me/export`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken") || "",
    },
  })
    .then((response) => {
      if (response.data.status) {
        const blob = new Blob([JSON.stringify(response.data.data, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `chatterloop-data-export-${Date.now()}.json`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } else {
        pushResponseAlert(
          dispatch,
          response,
          "We couldn't start your data export. Please try again.",
          currentAlertState,
        );
      }
      setisWaitingRequest(false);
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't start your data export. Please try again.",
        currentAlertState,
      );
      setisWaitingRequest(false);
    });
};

const DeleteAccountRequest = async (
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  return Axios.delete(`${envs.USER_SERVICE_API}/api/user/me`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken") || "",
    },
  })
    .then((response) => {
      if (response.data.status) {
        LogoutRequest(dispatch);
      } else {
        pushResponseAlert(
          dispatch,
          response,
          "We couldn't delete your account. Please try again.",
          currentAlertState,
        );
      }
      setisWaitingRequest(false);
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't delete your account. Please try again.",
        currentAlertState,
      );
      setisWaitingRequest(false);
    });
};

const BlockUserRequest = async (
  entityID: string,
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  return Axios.post(
    `${envs.USER_SERVICE_API}/api/user/blocks`,
    { entityID },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken") || "",
      },
    },
  )
    .then((response) => {
      pushAlert(
        dispatch,
        response.data.status ? "success" : "warning",
        resolveResponseMessage(response, "We couldn't block that account."),
        currentAlertState,
      );
      setisWaitingRequest(false);
      return response.data.status as boolean;
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't block that account.",
        currentAlertState,
      );
      setisWaitingRequest(false);
      return false;
    });
};

const PokeUserRequest = async (
  target_id: string,
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  return Axios.post(
    `${envs.USER_SERVICE_API}/api/user/poke`,
    { target_id },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken") || "",
      },
    },
  )
    .then((response) => {
      pushAlert(
        dispatch,
        response.data.status ? "success" : "warning",
        resolveResponseMessage(response, "We couldn't send that poke."),
        currentAlertState,
      );
      setisWaitingRequest(false);
      return response.data.status as boolean;
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't send that poke.",
        currentAlertState,
      );
      setisWaitingRequest(false);
      return false;
    });
};

const UnblockUserRequest = async (
  entityID: string,
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  return Axios.delete(`${envs.USER_SERVICE_API}/api/user/blocks`, {
    data: { entityID },
    headers: {
      "x-access-token": localStorage.getItem("authtoken") || "",
    },
  })
    .then((response) => {
      pushAlert(
        dispatch,
        response.data.status ? "success" : "warning",
        resolveResponseMessage(response, "We couldn't unblock that account."),
        currentAlertState,
      );
      setisWaitingRequest(false);
      return response.data.status as boolean;
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't unblock that account.",
        currentAlertState,
      );
      setisWaitingRequest(false);
      return false;
    });
};

const ListBlockedUsersRequest = async () => {
  return Axios.get(`${envs.USER_SERVICE_API}/api/user/blocks`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken") || "",
    },
  }).then((response) => (response.data.status ? response.data.data : []));
};

const ListDeviceSessionsRequest = async () => {
  return Axios.get(`${envs.USER_SERVICE_API}/api/user/devices`, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken") || "",
    },
  }).then((response) => (response.data.status ? response.data.data : []));
};

const RevokeDeviceSessionRequest = async (
  sessionID: string,
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  return Axios.delete(`${envs.USER_SERVICE_API}/api/user/devices`, {
    data: { sessionID },
    headers: {
      "x-access-token": localStorage.getItem("authtoken") || "",
    },
  })
    .then((response) => {
      pushAlert(
        dispatch,
        response.data.status ? "success" : "warning",
        resolveResponseMessage(response, "We couldn't sign that device out."),
        currentAlertState,
      );
      setisWaitingRequest(false);
      return response.data.status as boolean;
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't sign that device out.",
        currentAlertState,
      );
      setisWaitingRequest(false);
      return false;
    });
};

/**
 * POST /api/user/reports - files a report against any entity or one piece of
 * its content.
 *
 * `target_id` is the ENTITY id for target_type "user"/"realm", and the
 * artefact's own id for "post"/"comment"/"message". The server resolves which
 * entity is responsible either way, so this one call covers every surface.
 */
const SubmitReportRequest = async (
  params: {
    target_type: string;
    target_id: string;
    reason: string;
    description?: string;
  },
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  return Axios.post(`${envs.USER_SERVICE_API}/api/user/reports`, params, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken") || "",
    },
  })
    .then((response) => {
      pushAlert(
        dispatch,
        response.data.status ? "success" : "warning",
        response.data.status
          ? "Report submitted. Thank you for letting us know."
          : resolveResponseMessage(
              response,
              "We couldn't submit that report. Please try again.",
            ),
        currentAlertState,
      );
      setisWaitingRequest(false);
      return response.data.status as boolean;
    })
    .catch((err) => {
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't submit that report. Please try again.",
        currentAlertState,
      );
      setisWaitingRequest(false);
      return false;
    });
};

const UpdateProfileInfoRequest = async (
  params: any,
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  const payload = params;
  Axios.put(`${envs.USER_SERVICE_API}/api/user/me`, payload, {
    headers: {
      "x-access-token": localStorage.getItem("authtoken") || "",
    },
  })
    .then((response) => {
      if (response.data.status) {
        const userData: ConvertedResponse = convertLoginResponse(
          response.data.data,
        );

        pushAlert(
          dispatch,
          "success",
          "Successfully updated profile",
          currentAlertState,
        );

        dispatch({
          type: SET_AUTHENTICATION,
          payload: {
            authentication: {
              // Spread the current store state (not just a flat object) -
              // this reducer fully replaces authentication, so omitting
              // this would silently drop active_entity_context/
              // allowed_modules and white-screen the app.
              ...store.getState().authentication,
              auth: true,
              user: {
                userID: userData.id,
                username: userData.username,
                fullName: {
                  firstName: userData.fullname.firstName,
                  middleName: userData.fullname.middleName,
                  lastName: userData.fullname.lastName,
                },
                birthdate: userData.birthdate,
                gender: userData.gender,
                email: userData.email,
                isActivated: userData.isActivated,
                isVerified: userData.isVerified,
                isPrivate: userData.isPrivate,
                isComplete: userData.isComplete,
                pendingConsents: userData.pendingConsents,
                entity_id: userData.entity_id,
                profile: userData.profile,
                coverphoto: userData.coverphoto || "",
              },
            },
          },
        });
      } else {
        pushResponseAlert(
          dispatch,
          response,
          "We couldn't save those changes. Check the details and try again.",
          currentAlertState,
        );
      }
      setisWaitingRequest(false);
    })
    .catch((err) => {
      console.log(err.message);
      pushAlert(
        dispatch,
        "error",
        "Some fields might be invalid or already taken.",
        currentAlertState,
      );
      setisWaitingRequest(false);
    });
};

/**
 * Settings > Data & Privacy > Private profile.
 *
 * Same PUT /api/user/me as UpdateProfileInfoRequest, kept separate because
 * the outcome is not "profile updated": switching ON also narrows every
 * existing PUBLIC post to connections-only, and the response reports how many
 * with `posts_restricted`. Surfacing that is the point - a silent bulk
 * rewrite of someone's back catalogue is exactly the kind of thing a settings
 * toggle must say out loud.
 *
 * Switching back OFF does NOT re-publish those posts (server-side decision;
 * see apply_profile_privacy_to_posts), which the caller tells the user about
 * BEFORE they flip it on.
 */
const UpdateProfilePrivacyRequest = async (
  isPrivate: boolean,
  dispatch: Dispatch<any>,
  currentAlertState: any,
  setisWaitingRequest: any,
) => {
  return Axios.put(
    `${envs.USER_SERVICE_API}/api/user/me`,
    { is_private: isPrivate },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken") || "",
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        const restricted = response.data.posts_restricted || 0;

        pushAlert(
          dispatch,
          "success",
          isPrivate
            ? restricted > 0
              ? `Your profile is now private. ${restricted} existing ${
                  restricted === 1 ? "post is" : "posts are"
                } now visible to your contacts only.`
              : "Your profile is now private."
            : "Your profile is now public.",
          currentAlertState,
        );

        // Keep the store's copy of the account in step - the profile header
        // reads isPrivate off it for the lock icon.
        const current = store.getState().authentication;
        dispatch({
          type: SET_AUTHENTICATION,
          payload: {
            authentication: {
              ...current,
              user: {
                ...current.user,
                isPrivate,
              },
            },
          },
        });

        setisWaitingRequest(false);
        return true;
      }

      pushResponseAlert(
        dispatch,
        response,
        "We couldn't update your privacy setting.",
        currentAlertState,
      );
      setisWaitingRequest(false);
      return false;
    })
    .catch((err) => {
      // pushErrorAlert, not a fixed string, so a refusal says WHY.
      pushErrorAlert(
        dispatch,
        err,
        "We couldn't update your privacy setting.",
        currentAlertState,
      );
      setisWaitingRequest(false);
      return false;
    });
};

const CreateInitialConversation = async (otherEntityID: string) => {
  return await Axios.post(
    `${envs.CHATTERLOOP_API}/m/crtc`,
    { otherEntityID },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => {
      if (response.data.status) {
        return response.data.conversationID;
      }
      // Every "Message" button funnels through here, and starting a chat is
      // a permission the server enforces (conversations.create) - a refusal
      // used to make the button simply do nothing.
      notifyResponseFailure(response, "We couldn't open that chat.");
      return undefined;
    })
    .catch((err) => {
      notifyRequestError(err, "We couldn't open that chat.");
      return undefined;
    });
};

/**
 * Resolves the server's own `{status, message}` either way - a refusal
 * included - and throws a presentable RequestError on failure, which is
 * exactly what its caller reads. It used to resolve nothing on a refusal, so
 * the caller's `response.status` threw and the server's reason was lost.
 */
const ReplyAssistRequest = async (
  conversationID: string,
  messageID: string,
) => {
  return await Axios.post(
    `${envs.CHATTERLOOP_API}/prompt/reply-assist`,
    { conversationID, messageID },
    {
      headers: {
        "x-access-token": localStorage.getItem("authtoken"),
      },
    },
  )
    .then((response) => response.data)
    .catch((err) => {
      throw toRequestError(err);
    });
};

export {
  GetAllowedModulesRequest,
  SwitchEntityRequest,
  SwitchBackToSelfRequest,
  GetSwitchablePagesRequest,
  JoinRoomRequest,
  CreateTransportRequest,
  TransportConnectRequest,
  TransportProduceRequest,
  ConsumeRequest,
  CloseProducerRequest,
  LeaveRoomRequest,
  ParticipantStatusRequest,
  AuthCheck,
  LoginRequest,
  ThirdPartyAuthenticationRequest,
  RegisterRequest,
  LogoutRequest,
  VerifyCodeRequest,
  SearchRequest,
  EntitySearchRequest,
  EntitySuggestRequest,
  SearchOverviewRequest,
  SearchPeopleRequest,
  SearchRealmsRequest,
  SearchBotsRequest,
  SearchPostsRequest,
  NetworkOverviewRequest,
  NetworkSectionRequest,
  GroupShortcutsRequest,
  JoinRealmGroupRequest,
  ContactRequest,
  NotificationInitRequest,
  NotificationsOverviewV2Request,
  NotificationsSectionV2Request,
  NotificationsGroupedOverviewRequest,
  NotificationsGroupedSectionRequest,
  ReadNotificationsRequest,
  DeclineContactRequest,
  AcceptContactRequest,
  ContactsListInitRequest,
  SendMessageRequest,
  SendPostRequest,
  GetSendPostTargetsRequest,
  SendEphemeralReplyRequest,
  SendTextMessageRequest,
  SendFilesRequest,
  InitConversationRequest,
  InitConversationListRequest,
  ContactsListReusableRequest,
  CreateGroupChatRequest,
  CreateServerRequest,
  CreateConferenceRequest,
  CreateRealmInviteRequest,
  GetRealmInviteRequest,
  UpdateRealmInviteRequest,
  SeenMessageRequest,
  CallRequest,
  ActiveContactsRequest,
  RejectCallRequest,
  EndCallRequest,
  GetProfileInfo,
  CreatePostRequest,
  GetPostRequest,
  DeleteMessageRequest,
  ReactToMessageRequest,
  SetMessageReactionRequest,
  ConversationInfoRequest,
  ConversationFilesRequest,
  IsTypingBroadcastRequest,
  CommentTypingBroadcastRequest,
  AddNewMemberRequest,
  InitServerListRequest,
  InitServerConversationRequest,
  InitServerChannelsRequest,
  AddNewMemberToServer,
  CreateChannelRequest,
  GetMembersListInServer,
  GetFeedRequest,
  GetModerationDetailRequest,
  GetPopularTopicsRequest,
  GetTopicPostsRequest,
  GetPostPreviewRequest,
  NotificationOverrideRequest,
  GetFeedEmojisRequest,
  ReactionSaveRequest,
  GetReactionTotalRequest,
  CommentReactionSaveRequest,
  GetCommentReactionTotalRequest,
  GetCommentsRequest,
  SaveCommentRequest,
  DeleteCommentRequest,
  GetLinkPreviewRequest,
  PublicServersListRequest,
  LottieJSONRequest,
  GetDiaryTotalRequest,
  GetMoodListRequest,
  GetTagsListRequest,
  PostNewEntryRequest,
  GetUserEntriesRequest,
  GetEntryRequest,
  BroadcastCoordinatesRequest,
  SnapCoordinatesOpenRoute,
  UploadMediaRequest,
  VoiceRequest,
  CreatePageRequest,
  FollowRealmRequest,
  UnfollowRealmRequest,
  GetFollowRealmRequest,
  GetMyRealmsRequest,
  GetTopRealmsRequest,
  DeletePostRequest,
  GetMomentTrayRequest,
  GetMomentRingsRequest,
  GetEntityMomentsRequest,
  MarkEphemeralSeenRequest,
  GetEphemeralViewersRequest,
  UpdateMomentRequest,
  GetMomentArchiveRequest,
  CreateMomentRequest,
  GetThoughtsRailRequest,
  GetThoughtsRequest,
  GetOwnThoughtRequest,
  CreateThoughtRequest,
  UpdateThoughtRequest,
  UpdatePostRequest,
  SavePostRequest,
  UnsavePostRequest,
  RemovePostTagRequest,
  GetSavedPostsRequest,
  UpdateRealmMediaRequest,
  UpdateRealmRequest,
  GetRealmMembersRequest,
  GetRealmFollowersRequest,
  GetRoleDefinitionsRequest,
  UpdateMemberRoleRequest,
  RemoveRealmMemberRequest,
  TransferRealmOwnershipRequest,
  RemoveRealmFollowersRequest,
  UpdateChatHistoryRequest,
  ManualInitConversationListRequest,
  GetEncodingsRequest,
  ReconnectStaleCallerSessionRequest,
  CompleteProfileRequest,
  GetCurrentPoliciesRequest,
  AcceptPoliciesRequest,
  ExportAccountDataRequest,
  DeleteAccountRequest,
  BlockUserRequest,
  PokeUserRequest,
  UnblockUserRequest,
  ListBlockedUsersRequest,
  ListDeviceSessionsRequest,
  RevokeDeviceSessionRequest,
  SubmitReportRequest,
  UpdateProfileInfoRequest,
  UpdateProfilePrivacyRequest,
  AnswerFollowRequest,
  InitConversationListV1Request,
  InitConversationInfoRequest,
  ConversationCommandsRequest,
  CreateInitialConversation,
  ReplyAssistRequest,
  LookupAccountForDeletion,
  RequestAccountDeletionCode,
  ConfirmAccountDeletion,
  ResendVerificationCodeRequest,
};
