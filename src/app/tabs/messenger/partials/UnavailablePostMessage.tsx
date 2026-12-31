import { Icon } from "@/reusables/design";

export default function UnavailablePostMessage({ scene = false }: { scene?: boolean }) {
  return (
    <div className="cl-message-post-unavailable">
      <span className="cl-message-post-unavailable__icon">
        <Icon n="article" s={19} />
      </span>
      <span>This {scene ? "Scene" : "post"} is unavailable</span>
    </div>
  );
}
