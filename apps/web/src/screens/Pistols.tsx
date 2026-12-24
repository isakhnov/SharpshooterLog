import type { GunNote, Pistol } from '@sharpshooterlog/model';
import { OWNER, all, get, newId, now, put } from '../store/db';
import { Thumb } from '../ui/files';
import { Card, ConfirmButton, Header, NumIn, TextIn, go, useLive } from '../ui/kit';
import { Photos } from '../ui/Photos';
import { Links } from './Parts';

/** Rifles | Pistols, at the top of the Guns tab. */
export function GunSwitch({ on }: { on: 'rifles' | 'pistols' }) {
  return (
    <div className="seg wide" style={{ marginBottom: 10, alignSelf: 'flex-start' }}>
      <button className={on === 'rifles' ? 'on' : ''} onClick={() => go('rifles')}>
        Rifles
      </button>
      <button className={on === 'pistols' ? 'on' : ''} onClick={() => go('pistols')}>
        Pistols
      </button>
    </div>
  );
}

export function Pistols() {
  const list = useLive(() => all('pistols'));
  if (!list) return null;
  const add = async () => {
    const p: Pistol = { id: newId('pistol'), ownerId: OWNER, createdAt: now(), updatedAt: now(), name: 'New pistol', links: [], notes: [], photos: [] };
    await put('pistols', p);
    go('pistol/' + p.id);
  };
  const live = list.filter((p) => !p.retired).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <Header title="Pistols" sub="Papers, photos and notes for each" right={<button className="btn small" onClick={add}>New pistol</button>} />
      <main>
        <GunSwitch on="pistols" />
        {live.length === 0 && (
          <Card tone="quiet">
            <p className="small" style={{ margin: 0 }}>
              No pistols yet. Add one with its maker, model, serial number and photos; notes can hold steps such as disassembly, each with its photos.
            </p>
          </Card>
        )}
        {live.map((p) => (
          <Card key={p.id} onClick={() => go('pistol/' + p.id)}>
            <div className="row">
              {p.photos?.[0] && <Thumb id={p.photos[0]} />}
              <div className="grow">
                <span className="label">{p.name}</span>
                <div className="small muted">{[p.maker, p.model, p.calibre].filter(Boolean).join(' · ') || 'maker and model not set'}</div>
                <div className="small muted">
                  {p.serial ? `SN ${p.serial}` : 'no serial number'}
                  {p.issuedOn ? ` · issued ${p.issuedOn}` : ''}
                  {p.notes.length ? ` · ${p.notes.length} note${p.notes.length > 1 ? 's' : ''}` : ''}
                </div>
              </div>
            </div>
          </Card>
        ))}
      </main>
    </>
  );
}

export function PistolScreen({ id }: { id: string }) {
  const p = useLive(() => get('pistols', id).then((x) => x ?? null), [id]);
  if (p === undefined) return null;
  if (!p) return <Header title="Pistol not found" back="pistols" />;
  // Each change starts from what is stored now, so quick edits in a row don't undo each other.
  const save = async (change: (x: Pistol) => Partial<Pistol>) => {
    const cur = (await get('pistols', id)) ?? p;
    await put('pistols', { ...cur, ...change(cur) });
  };
  const saveNote = (nid: string, change: Partial<GunNote>) => save((x) => ({ notes: x.notes.map((n) => (n.id === nid ? { ...n, ...change } : n)) }));
  const moveNote = (nid: string, by: -1 | 1) =>
    save((x) => {
      const ns = x.notes.slice();
      const i = ns.findIndex((n) => n.id === nid);
      const j = i + by;
      if (i < 0 || j < 0 || j >= ns.length) return {};
      [ns[i], ns[j]] = [ns[j], ns[i]];
      return { notes: ns };
    });
  const maker = p.links.find((l) => l.source === 'maker');
  return (
    <>
      <Header title={p.name} back="pistols" sub={[p.maker, p.model, p.calibre].filter(Boolean).join(' · ') || undefined} />
      <main>
        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <TextIn label="Name" value={p.name} onCommit={(v) => save(() => ({ name: v || 'Pistol' }))} />
            <div className="grid2">
              <TextIn label="Maker" value={p.maker ?? ''} placeholder="Glock" onCommit={(v) => save(() => ({ maker: v }))} />
              <TextIn label="Model" value={p.model ?? ''} placeholder="19 Gen 5" onCommit={(v) => save(() => ({ model: v }))} />
            </div>
            <div className="grid2">
              <TextIn label="Calibre" value={p.calibre ?? ''} placeholder="9mm Luger" onCommit={(v) => save(() => ({ calibre: v }))} />
              <NumIn label="Rounds before it was logged here" value={p.roundsBefore} onCommit={(v) => save(() => ({ roundsBefore: v }))} />
            </div>
          </div>
        </Card>
        <Card>
          <h3>Photos and papers</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Photos ids={p.photos ?? []} onChange={(ids) => save(() => ({ photos: ids }))} label="Photos of this pistol" />
            <div className="grid2">
              <TextIn label="Serial number" value={p.serial ?? ''} onCommit={(v) => save(() => ({ serial: v || null }))} />
              <label className="field">
                <span>Date of issue</span>
                <input type="date" value={p.issuedOn ?? ''} onChange={(e) => save(() => ({ issuedOn: e.target.value || null }))} />
              </label>
            </div>
          </div>
        </Card>
        <Card>
          <h3>Maker's reference</h3>
          {maker && (
            <p className="small" style={{ marginTop: 0 }}>
              <a href={maker.url} target="_blank" rel="noreferrer">
                Open the maker's page
              </a>{' '}
              for specs, manuals and parts.
            </p>
          )}
          <Links links={p.links} save={(links) => save(() => ({ links }))} />
        </Card>
        <div className="between">
          <h2>Notes</h2>
          <button
            className="btn ghost small"
            onClick={() => save((x) => ({ notes: [...x.notes, { id: newId('note'), title: x.notes.length ? 'New note' : 'Disassembly', text: '', photos: [] }] }))}
          >
            Add a note
          </button>
        </div>
        {p.notes.length === 0 && <p className="small muted">Notes hold things like disassembly steps, cleaning or parts changed, each with its own photos in order.</p>}
        {p.notes.map((n, i) => (
          <Card key={n.id}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <TextIn label="Title" value={n.title} onCommit={(v) => saveNote(n.id, { title: v })} />
              <TextIn label="Text" multiline value={n.text} placeholder={'1. Unload and check it is clear.\n2. …'} onCommit={(v) => saveNote(n.id, { text: v })} />
              <Photos ids={n.photos} onChange={(ids) => saveNote(n.id, { photos: ids })} label="Photos, in order" />
              <div className="btns">
                <button className="btn ghost small" disabled={i === 0} onClick={() => moveNote(n.id, -1)}>
                  Move up
                </button>
                <button className="btn ghost small" disabled={i === p.notes.length - 1} onClick={() => moveNote(n.id, 1)}>
                  Move down
                </button>
                <ConfirmButton label="Delete note" ask={`Delete "${n.title}" and its photos from this pistol?`} onConfirm={() => save((x) => ({ notes: x.notes.filter((m) => m.id !== n.id) }))} />
              </div>
            </div>
          </Card>
        ))}
        <div className="btns">
          <ConfirmButton label="Retire" ask="Retire this pistol? Its record is kept." onConfirm={() => save(() => ({ retired: true })).then(() => go('pistols'))} />
        </div>
      </main>
    </>
  );
}
