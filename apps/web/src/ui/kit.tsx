import { useEffect, useState, type ReactNode } from 'react';
import { onChange } from '../store/db';

/** Read from the store, and read again whenever the store changes. */
export function useLive<T>(read: () => Promise<T>, deps: unknown[] = []): T | undefined {
  const [v, setV] = useState<T>();
  useEffect(() => {
    let live = true;
    const go = () => read().then((x) => live && setV(x));
    go();
    const off = onChange(go);
    return () => {
      live = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return v;
}

// Hash routes keep the app a set of static files, so the same build runs in a browser, on desktop
// and inside the Android wrapper.
export function useRoute(): string[] {
  const [h, setH] = useState(location.hash);
  useEffect(() => {
    const f = () => {
      setH(location.hash);
      window.scrollTo(0, 0);
    };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return h.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
}

export const go = (path: string) => (location.hash = '#/' + path);

export const f2 = (x: number | null | undefined, d = 2) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d));

/** Elevation in the scope unit, written the way it is dialled. */
export const up = (x: number | null | undefined, d = 2) => (x == null ? '–' : `${Math.abs(x).toFixed(d)} ${x < 0 ? 'down' : 'up'}`);

/** A hold or offset, left negative. */
export const lr = (x: number | null | undefined, d = 2) =>
  x == null ? '–' : Math.abs(x) < 0.005 ? '0' : `${Math.abs(x).toFixed(d)} ${x < 0 ? 'L' : 'R'}`;

export const hhmm = (t: number | null | undefined) =>
  t == null ? '' : `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}`;

export function Header({ title, back, sub, right }: { title: string; back?: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <header className="top">
      <div className="top-row">
        {back != null && (
          <a className="back" href={'#/' + back} aria-label="Back">
            ‹
          </a>
        )}
        <h1>{title}</h1>
        {right}
      </div>
      {sub && <div className="top-sub">{sub}</div>}
    </header>
  );
}

export function Card({ children, tone, onClick, className }: { children: ReactNode; tone?: 'warn' | 'quiet'; onClick?: () => void; className?: string }) {
  return (
    <div className={`card ${tone ?? ''} ${onClick ? 'tap' : ''} ${className ?? ''}`} onClick={onClick} role={onClick ? 'button' : undefined}>
      {children}
    </div>
  );
}

export function Tile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="tile">
      <div className="tile-l">{label}</div>
      <div className="tile-v">{value}</div>
      {sub && <div className="tile-s">{sub}</div>}
    </div>
  );
}

/** A number input that commits on blur or Enter, so the engine runs once per change, not per key. */
export function NumIn({
  value,
  onCommit,
  placeholder,
  step = 'any',
  label,
  hint,
  className,
}: {
  value: number | null | undefined;
  onCommit: (v: number | null) => void;
  placeholder?: string;
  step?: string;
  label?: string;
  hint?: ReactNode;
  className?: string;
}) {
  const [s, setS] = useState(value == null ? '' : String(value));
  useEffect(() => setS(value == null ? '' : String(value)), [value]);
  const commit = () => {
    const t = s.trim();
    const v = t === '' ? null : Number(t);
    if (t !== '' && !Number.isFinite(v)) return setS(value == null ? '' : String(value));
    if (v !== (value ?? null)) onCommit(v);
  };
  const input = (
    <input
      className={className}
      inputMode="decimal"
      type="text"
      step={step}
      value={s}
      placeholder={placeholder}
      aria-label={label}
      onChange={(e) => setS(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
  if (!label) return input;
  return (
    <label className="field">
      <span>{label}</span>
      {input}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function TextIn({
  value,
  onCommit,
  label,
  placeholder,
  multiline,
  hint,
}: {
  value: string | null | undefined;
  onCommit: (v: string) => void;
  label?: string;
  placeholder?: string;
  multiline?: boolean;
  hint?: ReactNode;
}) {
  const [s, setS] = useState(value ?? '');
  useEffect(() => setS(value ?? ''), [value]);
  const commit = () => s !== (value ?? '') && onCommit(s);
  const props = {
    value: s,
    placeholder,
    'aria-label': label,
    onChange: (e: { target: { value: string } }) => setS(e.target.value),
    onBlur: commit,
  };
  const input = multiline ? <textarea rows={3} {...props} /> : <input type="text" {...props} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
  if (!label) return input;
  return (
    <label className="field">
      <span>{label}</span>
      {input}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  hint,
}: {
  value: T | null | undefined;
  options: { value: T | ''; label: string }[];
  onChange: (v: T | null) => void;
  label?: string;
  hint?: ReactNode;
}) {
  const sel = (
    <select value={value ?? ''} aria-label={label} onChange={(e) => onChange((e.target.value || null) as T | null)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
  if (!label) return sel;
  return (
    <label className="field">
      <span>{label}</span>
      {sel}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Src({ children }: { children: ReactNode }) {
  return <span className="src">{children}</span>;
}
