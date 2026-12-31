import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useId } from "react";
import type { LucideIcon } from "lucide-react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import type { IconType } from "react-icons";
import { useModalFocus } from "@/reusables/encryption/useModalFocus";

export function Button({ icon: Icon, look = "", className = "", children, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { icon?: LucideIcon; look?: string }) {
  return <button type="button" {...props} className={"ev-button " + (look ? "ev-" + look : "") + " " + className}>
    {Icon && <Icon aria-hidden="true" />}{children}
  </button>;
}

export function IconButton({ label, icon: Icon, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: LucideIcon }) {
  return <button type="button" className="ev-icon" title={label} aria-label={label} {...props}>
    <Icon aria-hidden="true" />
  </button>;
}

export function Glyph({ icon: Icon = CalendarDays }: { icon?: LucideIcon }) {
  return <span className="ev-glyph" aria-hidden="true"><Icon /></span>;
}

export function EventAvatar({ name, profile, host = false }: { name: string; profile?: string | null; host?: boolean }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return <span className={"ev-avatar " + (host ? "ev-host" : "ev-person")} aria-hidden="true">
    {initials || "?"}
    {profile && profile !== "none" && profile !== "N/A" &&
      <img src={profile} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />}
  </span>;
}

export function Row({ title, detail, mark, onClick, href }: {
  title: string; detail?: ReactNode; mark?: ReactNode; onClick?: () => void; href?: string;
}) {
  const content = <>{mark}<span className="ev-copy"><strong>{title}</strong>
    {detail && <span className="ev-muted">{detail}</span>}</span><ChevronRight aria-hidden="true" /></>;
  return href
    ? <a className="ev-list-action" href={href} target="_blank" rel="noreferrer">{content}</a>
    : <button type="button" className="ev-list-action" onClick={onClick}>{content}</button>;
}

export function Picker({ label, value, detail, icon: Icon, onClick, disabled, valueContent }: {
  label: string; value: string; detail?: string; icon: LucideIcon; onClick: () => void; disabled?: boolean; valueContent?: ReactNode;
}) {
  return <div className="ev-field"><span>{label}</span>
    <Button className={valueContent ? "ev-pick ev-host-summary" : "ev-pick"} icon={Icon} onClick={onClick} disabled={disabled} aria-haspopup="dialog" aria-label={label + ", " + value}>
      <span className="ev-copy"><strong>{valueContent ?? value}</strong>{detail && <span className="ev-muted">{detail}</span>}</span>
      <ChevronDown aria-hidden="true" />
    </Button>
  </div>;
}

export function Info({ icon: Icon, title, detail }: { icon: LucideIcon | IconType; title: string; detail?: ReactNode }) {
  return <div className="ev-info"><Icon aria-hidden="true" /><div><strong>{title}</strong>
    {detail && <p className="ev-muted">{detail}</p>}</div></div>;
}

export function Notice({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return <div className="ev-notice"><Icon aria-hidden="true" /><span>{children}</span></div>;
}

export function Dialog({ title, onClose, onBack, children }: { title: string; onClose: () => void; onBack?: () => void; children: ReactNode }) {
  const heading = useId();
  const focus = useModalFocus<HTMLElement>(true, onClose);
  return <div className="ev-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={focus} className="ev-dialog ev-surface" role="dialog" aria-modal="true" aria-labelledby={heading}>
      <header className="ev-dialog-head" data-has-back={Boolean(onBack)}><div className="ev-row">
        {onBack && <IconButton label="Back" icon={ChevronLeft} onClick={onBack} />}
        <h2 id={heading} className="ev-title">{title}</h2></div>
        <IconButton label="Close" icon={X} onClick={onClose} /></header>
      <div className="ev-dialog-content">{children}</div>
    </section>
  </div>;
}

export function Header({ title, subtitle, onBack, children }: { title: string; subtitle?: string; onBack?: () => void; children?: ReactNode }) {
  return <header className="ev-top"><div className="ev-row">
    {onBack && <IconButton className="ev-icon ev-back" label="Back" icon={ChevronLeft} onClick={onBack} />}
    <div className="ev-header-copy"><h1>{title}</h1>{subtitle && <p className="ev-muted">{subtitle}</p>}</div></div>{children}</header>;
}

export function Filters<T extends string>({ values, current, label, select, tabs = false }: {
  values: ReadonlyArray<readonly [T, string]>; current: T; label: string; select: (value: T) => void; tabs?: boolean;
}) {
  return <div className={tabs ? "ev-switch" : "ev-actions"} role="group" aria-label={label}>
    {values.map(([key, name]) => <button key={key} className={tabs ? "" : "ev-filter"} type="button"
      aria-pressed={current === key} onClick={() => select(key)}>{name}</button>)}
  </div>;
}

export function SearchField({ label, value, onChange, placeholder }: {
  label: string; value: string; onChange: (value: string) => void; placeholder?: string;
}) {
  return <label className="ev-field"><span className="ev-sr-only">{label}</span>
    <input type="search" value={value} autoComplete="off" onChange={(event) => onChange(event.target.value)} placeholder={placeholder ?? label} />
  </label>;
}

export function PickerFeedback({ loading, error, next, more, retry }: {
  loading: boolean; error: string; next: boolean; more: () => void; retry: () => void;
}) {
  if (loading) return <p className="ev-muted" role="status">Loading…</p>;
  if (error) return <div className="ev-feedback" role="alert">{error}<Button look="soft" onClick={retry}>Try again</Button></div>;
  if (next) return <div><Button look="soft" onClick={more}>Load more</Button></div>;
  return null;
}
