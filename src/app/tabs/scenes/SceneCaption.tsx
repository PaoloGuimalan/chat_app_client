import { useEffect, useId, useRef, useState } from "react";
import { useHashtagNavigation } from "@/reusables/hooks/hashtags";

export default function SceneCaption({ text, html, viewer }: { text: string; html: string; viewer: boolean }) {
  const caption = useRef<HTMLDivElement>(null);
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const hashtagHandlers = useHashtagNavigation();
  const hasAdditionalLines = text.split(/\r\n|\r|\n/).length > 3;

  useEffect(() => {
    const element = caption.current;
    if (!viewer || expanded || !element) return;
    const measure = () => setOverflows(element.scrollHeight > element.clientHeight);
    measure();
    if (!window.ResizeObserver) return;
    const observer = new window.ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded, html, viewer]);

  if (!viewer) return <div className="cl-scene-caption-copy cl-text-body" data-expanded="false">{text}</div>;

  return (
    <>
      <div
        ref={caption}
        id={id}
        className="cl-scene-caption-copy cl-text-body"
        data-expanded={expanded}
        tabIndex={expanded ? 0 : undefined}
        role={expanded ? "region" : undefined}
        aria-label={expanded ? "Scene caption" : undefined}
        {...hashtagHandlers}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {(expanded || overflows || hasAdditionalLines) && (
        <button
          className="cl-scene-caption-toggle cl-text-caption"
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => {
            if (expanded && caption.current) caption.current.scrollTop = 0;
            setExpanded(!expanded);
          }}
        >
          {expanded ? "See less" : "See more"}
        </button>
      )}
    </>
  );
}
