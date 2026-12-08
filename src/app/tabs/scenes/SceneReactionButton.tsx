import { useEffect, useRef, useState } from "react";
import { BiLike } from "react-icons/bi";
import { useSelector } from "react-redux";
import PostEmojis from "@/app/reusables/PostEmojis";
import { useCommunityInteractionIdentity } from "@/reusables/hooks/communityInteractionIdentity";
import { notifyRequestError } from "@/reusables/hooks/errormessages";
import { ReactionSaveRequest } from "@/reusables/hooks/requests";
import type { AuthenticationInterface, Emoji, IPost } from "@/reusables/vars/interfaces";

export default function SceneReactionButton({ post, count, pending, onStart, onFinish }: {
  post: IPost;
  count: number;
  pending: boolean;
  onStart: (reaction: string | null) => void;
  onFinish: (saved: boolean) => void;
}) {
  const actor = useSelector(({ authentication }: { authentication: AuthenticationInterface }) =>
    authentication.active_entity_context?.id ?? authentication.user.entity_id);
  const emojis = useSelector(({ emojilist }: { emojilist: Emoji[] }) => emojilist);
  const [anonymous] = useCommunityInteractionIdentity(actor, post.post_id);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const hover = useRef<ReturnType<typeof setTimeout>>();
  const hold = useRef<ReturnType<typeof setTimeout>>();
  const origin = useRef<{ x: number; y: number }>();
  const held = useRef(false);
  const busy = useRef(false);
  const currentEmoji = emojis.find((emoji) => emoji.emoji_id === post.entity_reaction);

  const endHold = () => {
    clearTimeout(hold.current);
    origin.current = undefined;
  };

  useEffect(() => () => {
    clearTimeout(hold.current);
    clearTimeout(hover.current);
  }, []);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrap.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      if (wrap.current?.contains(document.activeElement)) button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const startReaction = (reaction: string | null) => {
    clearTimeout(hover.current);
    setOpen(false);
    onStart(reaction);
  };

  const react = async () => {
    if (held.current) {
      held.current = false;
      return;
    }
    const like = emojis.find((emoji) => emoji.emoji_content === "👍");
    if (!like || pending || busy.current) {
      if (!like) setOpen(true);
      return;
    }
    const sameIdentity = !post.community || anonymous === Boolean(post.entity_reaction_is_anonymous);
    const remove = post.entity_reaction === like.emoji_id && sameIdentity;
    busy.current = true;
    startReaction(remove ? null : like.emoji_id);
    try {
      await ReactionSaveRequest({
        post_id: post.post_id,
        emoji_id: like.emoji_id,
        method: remove ? "DELETE" : post.entity_reaction ? "PUT" : "POST",
        ...(post.community ? { is_anonymous: anonymous } : {}),
      });
      onFinish(true);
    } catch (error) {
      onFinish(false);
      notifyRequestError(error, "We couldn't save that reaction.");
    } finally {
      busy.current = false;
    }
  };

  return (
    <div
      ref={wrap}
      className="cl-scene-reaction"
      onPointerEnter={(event) => {
        clearTimeout(hover.current);
        if (event.pointerType === "mouse" && !open && !pending) hover.current = setTimeout(() => setOpen(true), 400);
      }}
      onPointerLeave={(event) => {
        endHold();
        clearTimeout(hover.current);
        if (event.pointerType === "mouse") hover.current = setTimeout(() => setOpen(false), 700);
      }}
    >
      <button
        ref={button}
        type="button"
        className="cl-scene-action cl-scene-reaction__trigger"
        aria-label={`React, ${count} ${count === 1 ? "reaction" : "reactions"}`}
        aria-pressed={Boolean(post.entity_reaction)}
        aria-expanded={open}
        disabled={pending}
        onClick={react}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          clearTimeout(hover.current);
          clearTimeout(hold.current);
          held.current = false;
          origin.current = { x: event.clientX, y: event.clientY };
          hold.current = setTimeout(() => {
            held.current = true;
            setOpen(true);
          }, 450);
        }}
        onPointerMove={(event) => {
          if (origin.current && Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y) > 10) {
            endHold();
          }
        }}
        onPointerUp={endHold}
        onPointerCancel={endHold}
        onPointerLeave={endHold}
        onContextMenu={(event) => {
          event.preventDefault();
          setOpen(true);
        }}
        onKeyDown={(event) => {
          held.current = false;
          if (event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {currentEmoji
          ? <span className="cl-scene-reaction__emoji" aria-hidden="true">{currentEmoji.emoji_content}</span>
          : <BiLike size={25} aria-hidden="true" />}
        <span aria-hidden="true">{count}</span>
      </button>
      {open && !pending && (
        <div className="cl-feed-card__reaction-popover cl-scene-reaction__picker">
          <PostEmojis
            community={post.community}
            viewerReactionIsAnonymous={post.entity_reaction_is_anonymous}
            post_id={post.post_id}
            reaction={post.entity_reaction}
            onProcessEmojiSelection={startReaction}
            onSuccessEmojiSelection={onFinish}
          />
        </div>
      )}
    </div>
  );
}
