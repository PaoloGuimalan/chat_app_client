import { Icon } from "@/reusables/design";

export interface ComposerMedia {
  id: number;
  name: string;
  reference: string;
  caption: string;
  referenceMediaType: "image" | "video";
  file: File;
}

interface PostMediaPreviewProps {
  media: ComposerMedia;
  disabled: boolean;
  editing: boolean;
  onEdit: () => void;
  onRemove: () => void;
}

export default function PostMediaPreview({ media, disabled, editing, onEdit, onRemove }: PostMediaPreviewProps) {
  return (
    <figure className="cl-pc-media-tile">
      {media.referenceMediaType === "video"
        ? <video src={media.reference} controls preload="metadata" playsInline aria-label={media.name} />
        : <img src={media.reference} alt={media.name} draggable={false} />}
      <div className="cl-pc-media-tools">
        <button type="button" className="cl-pc-icon-button" disabled={disabled}
          aria-label={"Edit caption for " + media.name} aria-expanded={editing} onClick={onEdit}>
          <Icon n="edit" s={15} />
        </button>
        <button type="button" className="cl-pc-icon-button" disabled={disabled}
          aria-label={"Remove " + media.name} onClick={onRemove}>
          <Icon n="close" s={15} />
        </button>
      </div>
    </figure>
  );
}
