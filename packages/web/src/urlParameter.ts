import { useSearchParams } from 'react-router-dom';

/** A query parameter as a string; the default value is removed from the URL instead of written. */
export function useTextParam(name: string, standard = '') {
  const [params, setParams] = useSearchParams();
  const wert = params.get(name) ?? standard;
  const setze = (neu: string) =>
    setParams(
      (prev) => {
        const n = new URLSearchParams(prev);
        if (neu === standard) n.delete(name);
        else n.set(name, neu);
        return n;
      },
      { replace: true },
    );
  return [wert, setze] as const;
}
