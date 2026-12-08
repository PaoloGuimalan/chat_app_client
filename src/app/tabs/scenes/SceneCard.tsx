import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { IoVolumeHighOutline, IoVolumeMuteOutline } from "react-icons/io5";
import { PiBookmarkSimple, PiBookmarkSimpleFill, PiChatCircle, PiPauseFill, PiPlayFill } from "react-icons/pi";
import CommunityInteractionMenu from "@/app/reusables/CommunityInteractionMenu";
import SharePostButton from "@/app/tabs/profile/user/SharePostButton";
import type { IPost } from "@/reusables/vars/interfaces";
import SceneReactionButton from "./SceneReactionButton";
import "./scene-card.css";

function sceneTime(seconds: number): string {
  const elapsed = Math.floor(seconds);
  return `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
}

export default function SceneCard({
  post,
  header,
  caption,
  visible,
  viewer = false,
  canInteract,
  onComment,
  share,
  save,
  reaction,
}: {
  post: IPost;
  header: ReactNode;
  caption: ReactNode;
  visible: boolean;
  viewer?: boolean;
  canInteract: boolean;
  onComment: () => void;
  share: { toFeed: () => void; inMessage: () => void; toMoment: () => void };
  save: { toggle: () => void; pending: boolean };
  reaction: { count: number; pending: boolean; onStart: (value: string | null) => void; onFinish: (saved: boolean) => void };
}) {
  const location = useLocation();
  const watchPath = `/scenes/${encodeURIComponent(post.post_id)}`;
  const backTo = location.pathname + location.search + location.hash;
  const source = post.references.find((reference) => reference.reference_media_type.includes("video"));
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [current, setCurrent] = useState(0);
  const [mediaDuration, setMediaDuration] = useState(0);
  const [seeking, setSeeking] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const duration = mediaDuration || (post.details?.duration_ms ?? 0) / 1000;
  const progress = duration ? Math.min(current / duration * 100, 100) : 0;
  const comments = post.score?.comments_count ?? 0;
  const saves = post.saves_count ?? 0;
  const readOnly = post.read_only || post.is_archived;

  useEffect(() => {
    if (!visible && !viewer && video.current && !video.current.paused) video.current.pause();
  }, [visible, viewer]);

  const togglePlayback = async () => {
    if (!video.current) return;
    try {
      if (video.current.paused) await video.current.play();
      else video.current.pause();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setVideoError(true);
    }
  };

  return (
    <article className={`cl-scene-card${viewer ? " cl-scene-card--viewer" : ""}`}>
      {source && (
        <video
          ref={video}
          className="cl-scene-card__video"
          src={source.reference}
          poster={post.details?.poster?.url}
          muted={muted}
          playsInline
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => setVideoError(true)}
          onDurationChange={(event) => {
            const seconds = event.currentTarget.duration;
            setMediaDuration(Number.isFinite(seconds) ? seconds : 0);
          }}
          onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
        />
      )}
      {!viewer && !readOnly && (
        <Link className="cl-scene-card__open" to={watchPath} state={{ sceneBackTo: backTo }} aria-label="Open Scene" />
      )}
      <header className="cl-scene-card__header">{header}</header>
      {videoError && <span className="cl-scene-card__video-error" role="status">This video couldn’t play.</span>}
      {source && !videoError && (
        <div className="cl-scene-card__playback">
          {post.details?.has_audio !== false && (
            <button className="cl-scene-playback-button cl-scene-playback-button--mute" type="button" onClick={() => setMuted((value) => !value)} aria-label={muted ? "Unmute" : "Mute"}>
              {muted ? <IoVolumeMuteOutline size={18} /> : <IoVolumeHighOutline size={18} />}
            </button>
          )}
          <button className="cl-scene-playback-button" type="button" onClick={togglePlayback} aria-label={playing ? "Pause Scene" : "Play Scene"}>
            {playing ? <PiPauseFill size={25} /> : <PiPlayFill size={25} />}
          </button>
        </div>
      )}
      <div className="cl-scene-card__caption">{caption}</div>
      {!readOnly && (
        <div className="cl-scene-card__rail">
          <div className="cl-scene-card__actions" role="group" aria-label="Post actions">
            {canInteract && <SceneReactionButton post={post} {...reaction} />}
            <button className="cl-scene-action" type="button" onClick={onComment} aria-label={`Comments, ${comments} ${comments === 1 ? "comment" : "comments"}`}>
              <PiChatCircle size={25} aria-hidden="true" />
              <span aria-hidden="true">{comments}</span>
            </button>
            {canInteract && (
              <>
                <SharePostButton
                  className="cl-scene-action"
                  count={post.score?.shares_count ?? 0}
                  onShareToFeed={share.toFeed}
                  onSendInMessage={share.inMessage}
                  onAddToMoment={share.toMoment}
                />
                <button
                  className="cl-scene-action"
                  type="button"
                  onClick={save.toggle}
                  disabled={save.pending}
                  aria-pressed={post.is_saved}
                  aria-label={`${post.is_saved ? "Unsave" : "Save"} Scene, ${saves} ${saves === 1 ? "save" : "saves"}`}
                >
                  {post.is_saved ? <PiBookmarkSimpleFill size={25} aria-hidden="true" /> : <PiBookmarkSimple size={25} aria-hidden="true" />}
                  <span aria-hidden="true">{saves}</span>
                </button>
              </>
            )}
          </div>
          <CommunityInteractionMenu post={post} scene />
        </div>
      )}
      {source && !videoError && (
        <div className="cl-scene-seek" data-seeking={seeking}>
          <span className="cl-scene-seek__times" aria-hidden="true">{sceneTime(current)} / {sceneTime(duration)}</span>
          <div className="cl-scene-seek__track" aria-hidden="true">
            <span style={{ width: `${progress}%` }} />
          </div>
          <input
            type="range"
            min={0}
            max={duration || 1}
            step="any"
            value={Math.min(current, duration)}
            disabled={!duration}
            aria-label="Seek Scene"
            aria-valuetext={`${sceneTime(current)} of ${sceneTime(duration)}`}
            onChange={(event) => {
              if (!video.current) return;
              const seconds = event.currentTarget.valueAsNumber;
              video.current.currentTime = seconds;
              setCurrent(seconds);
            }}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture?.(event.pointerId);
              setSeeking(true);
            }}
            onPointerUp={() => setSeeking(false)}
            onPointerCancel={() => setSeeking(false)}
            onLostPointerCapture={() => setSeeking(false)}
            onBlur={() => setSeeking(false)}
          />
        </div>
      )}
    </article>
  );
}
