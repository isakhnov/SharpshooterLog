import { useEffect, useState } from 'react';
import type { Ammo, Part, Rifle, Scope } from '@sharpshooterlog/model';
import { all, get, put } from '../store/db';
import type { LocalGroup, LocalSession } from '../store/types';
import { useLive } from '../ui/kit';
import { analyse, type Analysed } from './analysis';

export interface SessionView {
  sess: LocalSession;
  rifle: Rifle | undefined;
  scope: Scope | undefined;
  ammo: Ammo | undefined;
  parts: Part[];
}

/** A session with its rifle and parts, and the engine's analysis of it (rerun when inputs change). */
export function useSession(id: string) {
  const view = useLive<SessionView | null>(async () => {
    const sess = await get('sessions', id);
    if (!sess) return null;
    const [rifle, ammo, parts] = await Promise.all([get('rifles', sess.rifleId), sess.ammoId ? get('ammo', sess.ammoId) : undefined, all('parts')]);
    const scope = parts.find((p) => p.id === rifle?.scopeId) as Scope | undefined;
    return { sess, rifle, scope, ammo, parts };
  }, [id]);
  const [an, setAn] = useState<{ data?: Analysed; busy: boolean; error?: string }>({ busy: true });
  const key = view?.sess ? `${view.sess.updatedAt}|${view.scope?.unit}` : '';
  useEffect(() => {
    if (!view?.sess) return;
    let live = true;
    setAn((a) => ({ ...a, busy: true }));
    analyse(view.sess)
      .then((data) => live && setAn({ data, busy: false }))
      .catch((e) => live && setAn({ busy: false, error: String(e?.message ?? e) }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { view, ...an };
}

export async function saveSession(s: LocalSession, change: (s: LocalSession) => void) {
  const c: LocalSession = structuredClone(s);
  change(c);
  await put('sessions', c);
}

export function saveGroup(s: LocalSession, gid: string, change: (g: LocalGroup) => void) {
  return saveSession(s, (c) => {
    const g = c.groups.find((x) => x.id === gid);
    if (g) change(g);
  });
}
