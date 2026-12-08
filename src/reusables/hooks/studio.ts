export const studioMomentUrl = (returnTo: string) =>
  `/studio/?compose=moment&from=webapp&returnTo=${encodeURIComponent(returnTo)}`;

// Studio is a separately served app: React Router must not claim its path.
export const openStudioMoment = () => {
  window.location.assign(studioMomentUrl(window.location.pathname + window.location.search + window.location.hash));
};

export const openStudioScene = (communityId?: string) => {
  const { pathname, search, hash } = window.location;
  const destination = communityId ? `&community=${encodeURIComponent(communityId)}` : "";
  window.location.assign(`/studio/?compose=scene&from=webapp&returnTo=${encodeURIComponent(pathname + search + hash)}${destination}`);
};

// Same-origin, same-tab receipt written only after Studio confirms publication.
function consumeStudioNotice(type: "moment" | "scene", entityId: string, now: number): { pending?: unknown } | null {
  try {
    const key = `chatterloop:studio:${type}-shared`;
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    window.sessionStorage.removeItem(key);
    const notice = JSON.parse(raw);
    return notice.version === 1 && notice.destination === 'webapp' && notice.entityId === entityId &&
      Number.isFinite(notice.createdAt) && now >= notice.createdAt && now - notice.createdAt <= 300000
      ? notice : null;
  } catch { return null; }
}

export function consumeStudioMomentNotice(entityId: string, now = Date.now()): string | null {
  return consumeStudioNotice("moment", entityId, now) ? "Your Moment is live for 24 hours." : null;
}

export function consumeStudioSceneNotice(entityId: string, now = Date.now()): string | null {
  const notice = consumeStudioNotice("scene", entityId, now);
  if (!notice) return null;
  return notice.pending === true ? "Your Scene was submitted for approval." : "Your Scene is live.";
}
