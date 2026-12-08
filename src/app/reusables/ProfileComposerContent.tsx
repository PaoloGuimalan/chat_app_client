import { Avatar, Btn, Icon } from "@/reusables/design";
import type { AuthenticationInterface } from "@/reusables/vars/interfaces";
import { getActiveAvatar } from "@/reusables/hooks/reusable";
import { openStudioMoment, openStudioScene, type StudioSceneProfileTag } from "@/reusables/hooks/studio";
import { useSelector } from "react-redux";
import "@/styles/profile-composer.css";

/** Shared contents of the profile composer card; the caller owns its draft/modal. */
export default function ProfileComposerContent({
  placeholder,
  value,
  onChange,
  onOpen,
  showMoments = false,
  showScenes = false,
  communityId,
  profileTag,
}: {
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  onOpen: (withImage: boolean) => void;
  showMoments?: boolean;
  showScenes?: boolean;
  communityId?: string;
  profileTag?: StudioSceneProfileTag;
}) {
  const authentication = useSelector(
    (state: { authentication: AuthenticationInterface }) => state.authentication,
  );
  const active = authentication.active_entity_context;
  const avatar = getActiveAvatar(authentication);
  return (
    <>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <Avatar
          id={active?.id || authentication.user.entity_id}
          entityId={active?.id || authentication.user.entity_id}
          name={avatar.name || authentication.user.username}
          src={avatar.src}
          size={42}
        />
        <input
          type="text"
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          onFocus={() => onOpen(false)}
          onChange={event => onChange(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter") onOpen(false);
          }}
          className="tw-font-Inter"
          style={{
            flex: 1,
            minWidth: 0,
            height: 40,
            border: "none",
            outline: "none",
            background: "var(--input)",
            padding: "0 14px",
            borderRadius: 21,
            color: "var(--text)",
            fontSize: "var(--fs-body)",
          }}
        />
      </div>
      <div className="cl-profile-composer-actions">
        <button className="cl-profile-composer-media" type="button" onClick={() => onOpen(true)}>
          <Icon n="image" s={20} c="var(--green)" />
          Photos/Videos
        </button>
        {showMoments && !communityId && (
          <button className="cl-profile-composer-media" type="button" onClick={openStudioMoment}>
            <Icon n="timelapse" s={20} c="var(--brand)" />
            Moments
          </button>
        )}
        {showScenes && (
          <button className="cl-profile-composer-media" type="button" onClick={() => openStudioScene({ communityId, profileTag })}>
            <Icon n="movie" s={20} c="var(--brand)" />
            Scenes
          </button>
        )}
        <Btn size="sm" style={{ marginLeft: "auto", opacity: value.trim() ? 1 : 0.7 }} onClick={() => onOpen(false)}>
          Post
        </Btn>
      </div>
    </>
  );
}
