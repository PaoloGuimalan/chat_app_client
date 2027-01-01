/* eslint-disable @typescript-eslint/no-explicit-any */
import { SET_PAGE_MODAL } from "@/redux/types";
import { ReactNode, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import MapFeedSettings from "./section/MapFeedSettings";
import MapThemes from "./section/MapThemes";
import MapAudio from "./section/MapAudio";
import MapAnimations from "./section/MapAnimations";
import ArchivedMessages from "./section/ArchivedMessages";
import { Card, Icon, IconBtn, useTheme } from "@/reusables/design";
import PersonalInformation from "./section/PersonalInformation";
import Credentials from "./section/Credentials";
import DataPrivacy from "./section/DataPrivacy";
import BlockedAccounts from "./section/BlockedAccounts";
import DeviceSessions from "./section/DeviceSessions";
import envs from "@/reusables/hooks/env_configs";
import DeactivatedRealms from './section/DeactivatedRealms';

interface SettingsItem {
  key: string;
  icon: string;
  name: string;
  description: string;
  isDisabled: boolean;
  component: ReactNode | null;
}

interface SettingsCategory {
  category: string;
  description: string;
  items: SettingsItem[];
}

function Settings({ isModal }: { isModal: boolean }) {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { theme } = useTheme();

  const [modalPage, setmodalPage] = useState<{
    isToggled: boolean;
    component: ReactNode | null;
    key: string | null;
  }>({ isToggled: false, component: null, key: null });

  const screensizelistener = useSelector(
    (state: any) => state.screensizelistener,
  );

  const isMobileView = useMemo(
    () => screensizelistener.W <= 1100,
    [screensizelistener],
  );

  const mappedSettingsList: SettingsCategory[] = useMemo(
    () => [
      {
        category: "Account",
        description:
          "Review, Update, Validate, and Manage your informations on how you want it to appear.",
        items: [
          {
            key: "personal",
            icon: "account_circle",
            name: "Personal Information",
            description:
              "Change your name, birthdate, address, and your other public informations.",
            isDisabled: false,
            component: <PersonalInformation />,
          },
          {
            key: "credentials",
            icon: "key",
            name: "Credentials",
            description: "Setup or update your necessary account credentials.",
            isDisabled: false,
            component: <Credentials />,
          },
          {
            key: "data-privacy",
            icon: "shield",
            name: "Data & Privacy",
            description:
              "Export a copy of your data or permanently delete your account.",
            isDisabled: false,
            component: <DataPrivacy />,
          },
          {
            key: "device-sessions",
            icon: "devices",
            name: "Device Sessions",
            description:
              "See where you're logged in and sign out of other devices.",
            isDisabled: false,
            component: <DeviceSessions />,
          },
          {
            key: "blocked-accounts",
            icon: "block",
            name: "Blocked Accounts",
            description: "Manage accounts you've blocked.",
            isDisabled: false,
            component: <BlockedAccounts />,
          },
        ],
      },
      {
        category: "Messages",
        description:
          "Access your archived or restricted messages and other messaging settings",
        items: [
          {
            key: "archives",
            icon: "inventory_2",
            name: "Archives",
            description:
              "Check your archived messages and revisit conversations.",
            isDisabled: false,
            component: <ArchivedMessages />,
          },
          {
            key: "restricted",
            icon: "block",
            name: "Restricted",
            description:
              "Access your restricted conversations and/or unrestrict certain people.",
            isDisabled: true,
            component: <ArchivedMessages />,
          },
        ],
      },
      {
        category: "Map",
        description: "Manage Map Feed appearance, location, animations, and navigation audio.",
        items: [
          {
            key: "map",
            icon: "location_on",
            name: "Location",
            description: "Change how Map Feed uses or displays your location.",
            isDisabled: false,
            component: <MapFeedSettings />,
          },
          {
            key: "map-themes",
            icon: "palette",
            name: "Themes",
            description: "Choose how Map Feed looks.",
            isDisabled: false,
            component: <MapThemes />,
          },
          {
            key: "map-animations",
            icon: "slow_motion_video",
            name: "Animations",
            description: "Choose how the map moves between markers.",
            isDisabled: false,
            component: <MapAnimations />,
          },
          {
            key: "map-audio",
            icon: "volume_up",
            name: "Audio & Sound",
            description: "Choose how turn alerts play during navigation.",
            isDisabled: false,
            component: <MapAudio />,
          },
        ],
      },
      {category: 'Realms', description: 'Manage realms you can restore.', items: [{key:'deactivated-realms',icon:'restore',name:'Deactivated Realms',description:'Restore deactivated realms using an authorized profile.',isDisabled:false,component:<DeactivatedRealms/>}]},
    ],
    [],
  );

  const onItemClick = (it: SettingsItem) => {
    if (it.isDisabled || !it.component) return;
    setmodalPage({ isToggled: true, component: it.component, key: it.key });
  };

  const onBack = () => {
    if (isModal) {
      dispatch({ type: SET_PAGE_MODAL, payload: { pagemodal: null } });
      return;
    }
    if (modalPage.isToggled) {
      setmodalPage({ isToggled: false, component: null, key: null });
    } else {
      navigate("/");
    }
  };

  const renderList = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 12,
        flex: 1,
        minWidth: 0,
        overflowY: "auto",
        padding: "0 18px 24px",
      }}
    >
      {mappedSettingsList.map((cat) => (
        <Card
          key={cat.category}
          pad={20}
          style={{ borderRadius: "var(--r-sm)" }}
        >
          <div style={{ marginBottom: 14 }}>
            <div
              style={{ fontSize: 14, fontWeight: 750 }}
              className="tw-text-left"
            >
              {cat.category}
            </div>
            <div
              style={{
                fontSize: 12,
                color: "var(--text-3)",
                marginTop: 4,
              }}
              className="tw-text-left"
            >
              {cat.description}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {cat.items.map((it) => (
              <button
                key={it.key}
                disabled={it.isDisabled}
                onClick={() => onItemClick(it)}
                style={{
                  display: "flex",
                  gap: 12,
                  alignItems: "center",
                  width: "100%",
                  border: "none",
                  padding: 0,
                  background: "transparent",
                  cursor: it.isDisabled ? "not-allowed" : "pointer",
                  opacity: it.isDisabled ? 0.5 : 1,
                  textAlign: "left",
                  borderRadius: "var(--r-sm)",
                }}
              >
                <span
                  style={{
                    width: 50,
                    height: 50,
                    flex: "none",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon n={it.icon} s={36} c="#757b87" />
                </span>
                <span style={{ flex: 1 }}>
                  <span
                    style={{
                      display: "block",
                      fontSize: 14,
                      color: "var(--text)",
                    }}
                  >
                    {it.name}
                  </span>
                  <span
                    style={{
                      display: "block",
                      fontSize: 12,
                      color: "var(--text-3)",
                      marginTop: 2,
                    }}
                  >
                    {it.description}
                  </span>
                </span>
                {!it.isDisabled && !isMobileView && (
                  <Icon n="chevron_right" s={22} c="var(--text-3)" />
                )}
              </button>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );

  const renderDetail = modalPage.isToggled && (
    <Card
      pad={20}
      style={{
        flex: 1,
        minWidth: 0,
        maxWidth: isMobileView ? "100%" : "60%",
        borderRadius: "var(--r-sm)",
        margin: isMobileView ? "0 18px 24px" : "0 18px 24px 0",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {isMobileView && (
        <button
          onClick={() =>
            setmodalPage({ isToggled: false, component: null, key: null })
          }
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            border: "none",
            background: "transparent",
            color: "var(--brand)",
            fontWeight: 650,
            fontSize: 13,
            cursor: "pointer",
            padding: 0,
            marginBottom: 14,
            alignSelf: "flex-start",
          }}
        >
          <Icon n="arrow_back" s={18} />
          All settings
        </button>
      )}
      <div style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
        {modalPage.component}
      </div>
    </Card>
  );

  return (
    <div
      className="cl-redesign"
      data-theme={theme}
      style={{
        position: "absolute",
        inset: 0,
        background: "var(--bg)",
        display: "flex",
        flexDirection: "column",
        zIndex: 2,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "14px 22px",
          flex: "none",
        }}
      >
        {/* <IconBtn n="arrow_back" onClick={onBack} title="Back" /> */}
        <h1
          style={{
            margin: 0,
            fontSize: 22,
            fontWeight: 800,
            letterSpacing: "-0.02em",
          }}
        >
          Settings
        </h1>
        {/* marginLeft:auto here rather than on the close button below: this row
            is the only place both can sit, and two auto margins would split the
            free space between them instead of pinning both to the right. */}
        <span
          title={`Chatterloop ${envs.APP_VERSION}`}
          style={{
            marginLeft: "auto",
            fontSize: 12,
            fontWeight: 600,
            opacity: 0.55,
            letterSpacing: 0.2,
            whiteSpace: "nowrap",
          }}
        >
          {envs.APP_VERSION}
        </span>
        {isModal && (
          <IconBtn n="close" onClick={onBack} title="Close" />
        )}
      </div>
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: isMobileView ? "column" : "row",
          gap: 0,
        }}
      >
        {(!modalPage.isToggled || !isMobileView) && renderList}
        {renderDetail}
      </div>
    </div>
  );
}

export default Settings;
