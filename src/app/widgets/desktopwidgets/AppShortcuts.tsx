/* eslint-disable @typescript-eslint/no-explicit-any */
import { appShortcutIcons } from "./appShortcutIcons";
import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { HScrollRail } from "@/reusables/design";
import { SET_PAGE_MODAL } from "@/redux/types";
import Settings from "@/app/tabs/settings/Settings";
import { CalendarDays } from "lucide-react";
import { useRef } from "react";
import { CALENDAR_PATH, probeCalendar } from "@/app/calendar/calendarApi";
import { notify } from "@/reusables/hooks/errormessages";
import store from "@/redux/store";
import "../../../styles/account-menu.css";

export default function AppShortcuts({
  layout = "grid",
  hideSettings = false,
  onNavigate,
}: {
  layout?: "grid" | "rail";
  hideSettings?: boolean;
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const width = useSelector((state: any) => state.screensizelistener.W);
  const active = useSelector(
    (state: any) => state.authentication.active_entity_context,
  );
  const username = useSelector((state: any) => state.authentication.user.username);
  const allowed = useSelector((state: any) => state.authentication.allowed_modules as string[]);
  const checkingCalendar = useRef(false);

  async function openCalendar() {
    if (checkingCalendar.current) return;
    const authentication = store.getState().authentication;
    if (!authentication.auth) return;
    const entity = authentication.active_entity_context?.id || authentication.user.entity_id;
    checkingCalendar.current = true;
    try {
      const availability = await probeCalendar(entity, true);
      if (store.getState().authentication !== authentication) return;
      if (availability === "enabled") {
        navigate(CALENDAR_PATH);
        onNavigate?.();
      } else if (availability === "disabled") notify("warning", "Calendar is not available yet.");
      else notify("error", "Couldn’t check Calendar access. Try again.");
    } finally {
      checkingCalendar.current = false;
    }
  }
  const items = [
    ...(!hideSettings
      ? [
        {
          name: active?.is_switched ? "Manage realm" : "Settings",
          icon: appShortcutIcons.settings,
          route: active?.is_switched
            ? "/realms/" + active.realm_id
            : "/settings",
        },
      ]
      : []),
    ...(allowed.includes("module.notes.access") ? [{ name: "Notes", icon: appShortcutIcons.notes, route: "/notes" }] : []),
    ...(!active?.is_switched && allowed.includes("module.diary.access")
      ? [{ name: "Diary", icon: appShortcutIcons.diary, route: `/${encodeURIComponent(username)}/diary` }]
      : []),
    {
      name: "Calendar", icon: <CalendarDays aria-hidden="true" className="cl-calendar-shortcut-icon" />, route: CALENDAR_PATH,
    },
    { name: "Conference", icon: appShortcutIcons.conference, route: "/conference" },
    { name: "Studio", icon: appShortcutIcons.studio, route: "/studio/" },
    { name: "Servers", icon: appShortcutIcons.servers, route: "/servers" },
    { name: "Pages", icon: appShortcutIcons.pages, route: "/pages" },
    { name: "Community", icon: appShortcutIcons.community, route: "/communities" },
    { name: "Extension", icon: appShortcutIcons.extension, route: null },
  ];
  const tiles = items.map((item) => (
    <button
      key={item.name}
      type="button"
      className={`cl-app-shortcut${item.route === "/communities" ? " cl-app-shortcut--community" : ""}`}
      disabled={!item.route}
      title={item.route || layout === "rail" ? item.name : "Coming soon"}
      onClick={() => {
        if (!item.route) return;
        if (item.route === CALENDAR_PATH) {
          void openCalendar();
          return;
        }
        if (item.route === "/studio/") {
          window.location.assign(item.route);
          onNavigate?.();
          return;
        }
        if (item.route === "/settings" && width > 1100) {
          dispatch({
            type: SET_PAGE_MODAL,
            payload: {
              pagemodal: { name: "Settings", component: <Settings isModal /> },
            },
          });
        } else navigate(item.route);
        onNavigate?.();
      }}
    >
      <span className="cl-app-shortcut-icon">{item.icon}</span>
      <span className="cl-app-shortcut-label">{item.name}</span>
      {layout === "grid" && !item.route && (
        <span className="cl-app-shortcut-hint">Coming soon</span>
      )}
    </button>
  ));
  return layout === "rail" ? (
    <HScrollRail
      label="Apps"
      gap={2}
      style={{ marginInline: 4 }}
      trackStyle={{ overflowX: "auto", justifyContent: "flex-start", paddingTop: 2, paddingBottom: 2 }}
    >
      {tiles}
    </HScrollRail>
  ) : (
    <div className="cl-app-shortcuts-grid">{tiles}</div>
  );
}

