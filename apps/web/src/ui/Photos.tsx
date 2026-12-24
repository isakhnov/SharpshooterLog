import { useState } from 'react';
import { addFile } from '../store/db';
import { useFileUrl } from './files';
import { ConfirmButton } from './kit';

const MAX_SIDE = 2048;

/**
 * A photo for the record, scaled to at most 2048 px on its long side as JPEG: plenty to read a serial
 * or follow a step, and small enough to sync (a camera's own file can pass Drive's 5 MB upload).
 */
async function shrink(f: File): Promise<Blob> {
  const bm = await createImageBitmap(f);
  const k = Math.min(1, MAX_SIDE / Math.max(bm.width, bm.height));
  if (k === 1 && f.size < 1_500_000) return f;
  const c = document.createElement('canvas');
  c.width = Math.round(bm.width * k);
  c.height = Math.round(bm.height * k);
  c.getContext('2d')!.drawImage(bm, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b ?? f), 'image/jpeg', 0.85));
}

function Tile({ id, onOpen }: { id: string; onOpen: () => void }) {
  const url = useFileUrl(id);
  return (
    <button className="photo" onClick={onOpen} aria-label="Open photo">
      {url && <img src={url} alt="" />}
    </button>
  );
}

function Viewer({ ids, at, onMove, onClose, onRemove }: { ids: string[]; at: number; onMove: (i: number) => void; onClose: () => void; onRemove?: (id: string) => void }) {
  const url = useFileUrl(ids[at]);
  return (
    <div className="viewer" onClick={onClose}>
      {url && <img src={url} alt="" onClick={(e) => e.stopPropagation()} />}
      <div className="btns" onClick={(e) => e.stopPropagation()}>
        <button className="btn small" disabled={at === 0} onClick={() => onMove(at - 1)}>
          ‹ Previous
        </button>
        <span className="small">
          {at + 1} of {ids.length}
        </span>
        <button className="btn small" disabled={at === ids.length - 1} onClick={() => onMove(at + 1)}>
          Next ›
        </button>
        {onRemove && <ConfirmButton label="Remove" ask="Remove this photo?" onConfirm={() => onRemove(ids[at])} />}
        <button className="btn small primary" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

/** Photos of a record: take one, choose from the gallery, view full size, remove. */
export function Photos({ ids, onChange, label = 'Photos' }: { ids: string[]; onChange: (ids: string[]) => void; label?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const got: string[] = [];
      for (const f of Array.from(files)) {
        if (!f.type.startsWith('image/')) continue;
        const b = await shrink(f);
        got.push((await addFile(b, f.name.replace(/\.\w+$/, '') + '.jpg')).id);
      }
      onChange([...ids, ...got.filter((g) => !ids.includes(g))]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="field">
      <span>{label}</span>
      {ids.length > 0 && (
        <div className="photos">
          {ids.map((id, i) => (
            <Tile key={id} id={id} onOpen={() => setOpen(i)} />
          ))}
        </div>
      )}
      <div className="btns">
        <label className="btn small">
          {busy ? 'Adding…' : 'Take a photo'}
          <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => void add(e.target.files).then(() => (e.target.value = ''))} />
        </label>
        <label className="btn small ghost">
          Choose photos
          <input type="file" accept="image/*" multiple hidden onChange={(e) => void add(e.target.files).then(() => (e.target.value = ''))} />
        </label>
      </div>
      {open != null && ids[open] && (
        <Viewer
          ids={ids}
          at={open}
          onMove={setOpen}
          onClose={() => setOpen(null)}
          onRemove={(id) => {
            onChange(ids.filter((x) => x !== id));
            setOpen(null);
          }}
        />
      )}
    </div>
  );
}
