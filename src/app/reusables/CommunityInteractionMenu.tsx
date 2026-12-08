import { useRef } from "react";
import { useSelector } from "react-redux";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Avatar, Icon } from "@/reusables/design";
import { getActiveAvatar } from "@/reusables/hooks/reusable";
import { useCommunityInteractionIdentity } from "@/reusables/hooks/communityInteractionIdentity";
import { useScopedPortalRoot } from "@/reusables/hooks/useScopedPortalRoot";
import type { AuthenticationInterface, IPost } from "@/reusables/vars/interfaces";
import { AnonymousAvatar } from "./ContributionAuthor";
import "@/styles/community-interaction.css";

const SCENE_AVATAR_SIZE = 36;

/** One identity preference for this post's reactions, comments and replies. */
export default function CommunityInteractionMenu({
  post,
  scene = false,
}: {
  post: Pick<IPost, "post_id" | "community">;
  scene?: boolean;
}) {
  const authentication = useSelector(
    (state: { authentication: AuthenticationInterface }) => state.authentication,
  );
  if (!authentication.auth) return null;
  const canSwitch = post.community && (!post.community.is_private || post.community.is_member);
  if (!canSwitch && !scene) return null;

  const actor = authentication.active_entity_context?.id ?? authentication.user.entity_id;
  const avatar = getActiveAvatar(authentication);
  const fullName = authentication.user.fullName;
  const profileName = authentication.active_entity_context?.is_switched
    ? authentication.active_entity_context.name
    : [fullName?.firstName, fullName?.middleName, fullName?.lastName]
      .filter(part => part && part !== "N/A").join(" ");
  const name = profileName || avatar.name || "My profile";
  const profileAvatar = (size: number) => <Avatar id={actor} name={name} src={avatar.src} size={size} />;
  return canSwitch
    ? <MemberInteractionMenu actor={actor} postId={post.post_id} name={name} profileAvatar={profileAvatar} scene={scene} />
    : <span className="cl-scene-identity-static" title={name}>{profileAvatar(SCENE_AVATAR_SIZE)}</span>;
}

function MemberInteractionMenu({ actor, postId, name, profileAvatar, scene }: {
  actor: string;
  postId: string;
  name: string;
  profileAvatar: (size: number) => React.ReactNode;
  scene: boolean;
}) {
  const [anonymous, setAnonymous] = useCommunityInteractionIdentity(actor, postId);
  const trigger = useRef<HTMLButtonElement>(null);
  const portalRoot = useScopedPortalRoot(trigger);

  return (
    <DropdownMenu.Root key={`${actor}:${postId}`} modal={false}>
      <DropdownMenu.Trigger asChild>
        <button
          ref={trigger}
          type="button"
          className={`cl-community-interaction-trigger${scene ? " cl-scene-identity-trigger" : ""}`}
          aria-label={`Interact as ${anonymous ? "Anonymous" : name}`}
          title="Interact as"
          onClick={event => event.stopPropagation()}
        >
          {anonymous ? <AnonymousAvatar size={scene ? SCENE_AVATAR_SIZE : 24} /> : profileAvatar(scene ? SCENE_AVATAR_SIZE : 24)}
          <Icon n="expand_more" s={scene ? 17 : 14} c={scene ? "currentColor" : "var(--text-3)"} />
        </button>
      </DropdownMenu.Trigger>
      {portalRoot && (
        <DropdownMenu.Portal container={portalRoot}>
          <DropdownMenu.Content
            className="cl-community-interaction-menu"
            align="end"
            side="top"
            sideOffset={8}
            collisionPadding={12}
            aria-label="Interact as"
            onClick={event => event.stopPropagation()}
          >
            <DropdownMenu.Label className="cl-community-interaction-menu__label">
              Interact as
            </DropdownMenu.Label>
            <DropdownMenu.RadioGroup
              value={anonymous ? "anonymous" : "profile"}
              onValueChange={value => setAnonymous(value === "anonymous")}
            >
              <DropdownMenu.RadioItem value="profile" aria-label={name} className="cl-community-interaction-menu__option">
                {profileAvatar(24)}<span>{name}</span>
                <DropdownMenu.ItemIndicator><Icon n="check" s={16} /></DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
              <DropdownMenu.RadioItem value="anonymous" aria-label="Anonymous" className="cl-community-interaction-menu__option">
                <AnonymousAvatar size={24} /><span>Anonymous</span>
                <DropdownMenu.ItemIndicator><Icon n="check" s={16} /></DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      )}
    </DropdownMenu.Root>
  );
}
