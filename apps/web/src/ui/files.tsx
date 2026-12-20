import { useEffect, useState } from 'react';
import { getFile } from '../store/db';

/** A viewable URL for a stored file. */
export function useFileUrl(id: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return setUrl(null);
    let u: string | null = null;
    let live = true;
    getFile(id).then((f) => {
      if (!f || !live) return;
      u = URL.createObjectURL(f.blob);
      setUrl(u);
    });
    return () => {
      live = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [id]);
  return url;
}

export function Thumb({ id }: { id: string | null }) {
  const url = useFileUrl(id);
  return url ? <img className="thumb" src={url} alt="Screenshot" /> : <div className="thumb" />;
}
