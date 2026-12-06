import { BildZuschnitt } from './BildZuschnitt';
import type { Ausschnitt } from './profilbild';

/** Dialog to pick the square part of a chosen picture that becomes the profile picture. */
export function ProfilbildZuschnitt({
  datei,
  onAbbrechen,
  onUebernehmen,
}: Readonly<{
  datei: File | null;
  onAbbrechen: () => void;
  onUebernehmen: (datei: File, ausschnitt: Ausschnitt) => void;
}>) {
  return (
    <BildZuschnitt
      datei={datei}
      aspect={1}
      rund
      onAbbrechen={onAbbrechen}
      onUebernehmen={onUebernehmen}
    />
  );
}
