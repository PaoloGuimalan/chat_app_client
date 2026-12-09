import { useEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { IoVolumeHighOutline, IoVolumeMuteOutline } from "react-icons/io5";
import { PiArrowLeft, PiBookmarkSimple, PiBookmarkSimpleFill, PiChatCircle, PiPauseFill, PiPlayFill } from "react-icons/pi";
import CommunityInteractionMenu from "@/app/reusables/CommunityInteractionMenu";
import { observeFeedAutoplay, startPlayback, takeManualFeedPlayback } from "@/app/reusables/videoPlayback";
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
  options,
  onBack,
  autoPlay,
  feedCard,
  viewer = false,
  canInteract,
  showActions = true,
  commentPanel,
  onComment,
  share,
  save,
  reaction,
}: {
  post: IPost;
  header: ReactNode;
  caption: ReactNode;
  options?: ReactNode;
  onBack?: () => void;
  autoPlay: boolean;
  feedCard?: { readonly current: HTMLElement | null };
  viewer?: boolean;
  canInteract: boolean;
  showActions?: boolean;
  commentPanel?: { id: string; open: boolean; trigger: RefObject<HTMLButtonElement> };
  onComment: () => void;
  share: { toFeed: () => void; inMessage: () => void; toMoment: () => void };
  save: { toggle: () => void; pending: boolean };
  reaction: { count: number; pending: boolean; onStart: (value: string | null) => void; onFinish: (saved: boolean) => void };
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const playOnOpen = viewer && location.state?.playSceneOnOpen === true;
  const startTime: unknown = location.state?.sceneStartTime;
  const watchPath = `/scenes/${encodeURIComponent(post.post_id)}`;
  const watchState = {
    sceneBackTo: location.pathname + location.search + location.hash,
    playSceneOnOpen: true,
  };
  const source = post.references.find((reference) => reference.reference_media_type.includes("video"))?.reference;
  const root = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const seekTrack = useRef<HTMLDivElement>(null);
  const clearSeekListeners = useRef<() => void>();
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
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
    if (viewer || !root.current || !video.current || !window.IntersectionObserver) return;
    const media = video.current;
    let previousZone: "hidden" | "partly" | "watching" | undefined;
    // Match ordinary feed videos: keep the viewer's pause while in the
    // watching zone, autoplay on entry, and only stop once fully out of view.
    const observer = new window.IntersectionObserver(([entry]) => {
      if (!entry) return;
      const ratio = entry.isIntersecting ? entry.intersectionRatio : 0;
      const zone = ratio <= 0 ? "hidden" : ratio >= 0.49 ? "watching" : "partly";
      if (zone === previousZone) return;
      previousZone = zone;
      if (zone === "hidden" && !media.paused) media.pause();
      if (zone === "watching" && autoPlay && !feedCard) startPlayback(media, true);
    }, { threshold: [0, 0.5] });
    observer.observe(root.current);
    return () => {
      observer.disconnect();
      if (!media.paused) media.pause();
    };
  }, [autoPlay, feedCard, source, viewer]);

  useEffect(() => {
    const card = feedCard?.current;
    const media = video.current;
    if (!card || !media || !autoPlay || viewer || !window.IntersectionObserver) return;
    return observeFeedAutoplay(card, media, () => true);
  }, [autoPlay, feedCard, source, viewer]);

  useEffect(() => {
    const media = video.current;
    if (!viewer || !media) return;
    let active = true;
    if (playOnOpen) {
      if (typeof startTime === "number" && Number.isFinite(startTime) && startTime > 0) {
        // Before metadata arrives, currentTime sets the starting position.
        media.currentTime = startTime;
        setCurrent(startTime);
      }
      if (media.paused) startPlayback(media, true, () => active);
    }
    return () => {
      active = false;
      if (!media.paused) media.pause();
    };
  }, [playOnOpen, source, startTime, viewer]);

  useEffect(() => () => clearSeekListeners.current?.(), [source]);

  const openScene = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey) return;
    const time = video.current?.currentTime ?? 0;
    if (!Number.isFinite(time) || time <= 0) return;
    event.preventDefault();
    navigate(watchPath, { state: { ...watchState, sceneStartTime: time } });
  };

  const togglePlayback = () => {
    const media = video.current;
    if (!media) return;
    takeManualFeedPlayback(media);
    if (media.paused || media.ended) startPlayback(media, false);
    else media.pause();
  };

  const seek = (seconds: number) => {
    if (!video.current) return;
    video.current.currentTime = seconds;
    setCurrent(seconds);
  };

  const seekFromPointer = (clientX: number) => {
    const track = seekTrack.current?.getBoundingClientRect();
    if (!track?.width) return;
    const fraction = Math.max(0, Math.min(1, (clientX - track.left) / track.width));
    seek(fraction * duration);
  };

  const beginSeeking = (event: ReactPointerEvent<HTMLInputElement>) => {
    if (event.button !== 0 || !duration || clearSeekListeners.current) return;
    event.preventDefault();
    const { currentTarget: slider, pointerId } = event;
    slider.focus({ preventScroll: true });
    slider.setPointerCapture?.(pointerId);
    seekFromPointer(event.clientX);
    setSeeking(true);

    // Native range inputs can lose pointer capture outside their box.
    const move = (pointer: PointerEvent) => {
      if (pointer.pointerId === pointerId) seekFromPointer(pointer.clientX);
    };
    const cancel = () => {
      clearSeekListeners.current?.();
      setSeeking(false);
    };
    const finish = (pointer: PointerEvent) => {
      if (pointer.pointerId !== pointerId) return;
      if (pointer.type === "pointerup") seekFromPointer(pointer.clientX);
      cancel();
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", finish, true);
    window.addEventListener("pointercancel", finish, true);
    window.addEventListener("blur", cancel);
    clearSeekListeners.current = () => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", finish, true);
      window.removeEventListener("pointercancel", finish, true);
      window.removeEventListener("blur", cancel);
      clearSeekListeners.current = undefined;
    };
  };

  const playbackLabel = playing ? "Pause Scene" : "Play Scene";
  const playbackIcon = playing ? <PiPauseFill size={36} aria-hidden="true" /> : <PiPlayFill size={36} aria-hidden="true" />;

  return (
    <article ref={root} className={`cl-scene-card${viewer ? " cl-scene-card--viewer" : ""}`} data-playing={playing}>
      <div className="cl-scene-card__media">
        {source && (
          <video
            ref={video}
            className="cl-scene-card__video"
            src={source}
            poster={post.details?.poster?.url}
            playsInline
            preload="metadata"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onError={() => setVideoError(true)}
            onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
            onDurationChange={(event) => {
              const seconds = event.currentTarget.duration;
              setMediaDuration(Number.isFinite(seconds) ? seconds : 0);
            }}
            onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
          />
        )}
        {source && !videoError && (
          <div ref={seekTrack} className="cl-scene-seek__track" aria-hidden="true">
            <span style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>
      {!viewer && !readOnly && (
        <Link className="cl-scene-card__open" to={watchPath} state={watchState} onClick={openScene} aria-label="Open Scene" />
      )}
      {viewer && source && !videoError && (
        <button className="cl-scene-card__open cl-scene-card__play-surface" type="button" onClick={togglePlayback} aria-label={playbackLabel}>
          {playbackIcon}
        </button>
      )}
      {viewer && onBack && (
        <button className="cl-scene-card__back" type="button" onClick={onBack} aria-label="Back to previous view">
          <PiArrowLeft size={28} aria-hidden="true" />
        </button>
      )}
      {options && <div className="cl-scene-card__options">{options}</div>}
      {!viewer && <header className="cl-scene-card__header cl-scene-card__header--inline">{header}</header>}
      {videoError && <span className="cl-scene-card__video-error" role="status">This video couldn’t play.</span>}
      {source && !videoError && (
        <div className="cl-scene-card__playback">
          {post.details?.has_audio !== false && (
            <button className="cl-scene-playback-button cl-scene-playback-button--mute" type="button" onClick={() => {
              const media = video.current;
              if (media) media.muted = !media.muted;
            }} aria-label={muted ? "Unmute" : "Mute"}>
              {muted ? <IoVolumeMuteOutline size={26} aria-hidden="true" /> : <IoVolumeHighOutline size={26} aria-hidden="true" />}
            </button>
          )}
          {!viewer && (
            <button className="cl-scene-playback-button" type="button" onClick={togglePlayback} aria-label={playbackLabel}>
              {playbackIcon}
            </button>
          )}
        </div>
      )}
      <div className="cl-scene-card__caption">
        {viewer && <header className="cl-scene-card__header">{header}</header>}
        {caption}
      </div>
      {!readOnly && showActions && (
        <div className="cl-scene-card__rail">
          <div className="cl-scene-card__actions" role="group" aria-label="Post actions">
            {canInteract && <SceneReactionButton post={post} {...reaction} />}
            <button className="cl-scene-action" type="button" onClick={onComment} ref={commentPanel?.trigger}
              aria-expanded={commentPanel?.open} aria-controls={commentPanel?.id}
              aria-label={`Comments, ${comments} ${comments === 1 ? "comment" : "comments"}`}>
              <PiChatCircle aria-hidden="true" />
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
                  {post.is_saved ? <PiBookmarkSimpleFill aria-hidden="true" /> : <PiBookmarkSimple aria-hidden="true" />}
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
              if (!clearSeekListeners.current) seek(event.currentTarget.valueAsNumber);
            }}
            onPointerDown={beginSeeking}
          />
        </div>
      )}
    </article>
  );
}
