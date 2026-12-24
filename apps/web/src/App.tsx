import { useEffect } from 'react';
import { DEMO } from './mode';
import { outbox } from './store/db';
import { useLive, useRoute } from './ui/kit';
import { ChangeLoad } from './screens/ChangeLoad';
import { Dope } from './screens/Dope';
import { Group } from './screens/Group';
import { Home } from './screens/Home';
import { NewSession } from './screens/NewSession';
import { AmmoList, AmmoScreen } from './screens/Ammo';
import { PartScreen, Parts } from './screens/Parts';
import { PistolScreen, Pistols } from './screens/Pistols';
import { Reference } from './screens/Reference';
import { BaseScreen, RifleScreen, Rifles } from './screens/Rifles';
import { Session } from './screens/Session';
import { ShareIn } from './screens/ShareIn';
import { Sync } from './screens/Sync';

const TABS: [string, string][] = [
  ['', 'Sessions'],
  ['dope', 'Dope'],
  ['rifles', 'Guns'],
  ['ammo', 'Ammo'],
  ['parts', 'Parts'],
  ['sync', 'Settings'],
];

function screen(r: string[]) {
  switch (r[0]) {
    case 'new':
      return <NewSession withShared={r[1] === 'shared'} />;
    case 'session':
      return r[2] === 'group' ? <Group sessionId={r[1]} groupId={r[3]} /> : <Session id={r[1]} />;
    case 'dope':
      return <Dope rifleId={r[1]} />;
    case 'ref':
      return <Reference rifleId={r[1]} ammoId={r[2]} />;
    case 'change':
      return <ChangeLoad rifleId={r[1]} toId={r[2]} />;
    case 'rifles':
      return <Rifles />;
    case 'rifle':
      return <RifleScreen id={r[1]} />;
    case 'base':
      return <BaseScreen id={r[1]} />;
    case 'pistols':
      return <Pistols />;
    case 'pistol':
      return <PistolScreen id={r[1]} />;
    case 'parts':
      return <Parts kind={r[1]} />;
    case 'part':
      return <PartScreen id={r[1]} />;
    case 'ammo':
      return r[1] ? <AmmoScreen id={r[1]} /> : <AmmoList />;
    case 'sync':
      return <Sync />;
    case 'share':
      return <ShareIn />;
    default:
      return <Home />;
  }
}

const tabOf = (r: string[]) =>
  ({ dope: 'dope', change: 'dope', ref: 'dope', rifles: 'rifles', rifle: 'rifles', base: 'rifles', pistols: 'rifles', pistol: 'rifles', parts: 'parts', part: 'parts', ammo: 'ammo', sync: 'sync' })[
    r[0] as string
  ] ?? '';

export function App() {
  const r = useRoute();
  const pending = useLive(() => outbox().then((o) => o.length)) ?? 0;
  const wide = r[0] === 'session' && r[2] !== 'group';
  useEffect(() => {
    document.getElementById('root')?.classList.toggle('wide', wide);
  }, [wide]);
  const tab = tabOf(r);
  return (
    <>
      {screen(r)}
      {DEMO && <div className="tryout">Try-out · nothing is saved · reloading starts over</div>}
      <nav className="tabs">
        {TABS.map(([path, label]) => (
          <a key={path} href={'#/' + path} className={tab === path ? 'on' : ''}>
            {label}
            {path === 'sync' && pending > 0 && <span className="badge">{pending}</span>}
          </a>
        ))}
      </nav>
    </>
  );
}
