import { useMemo } from 'react';
import type { ProtokollDokument, ProtokollDto, ProtokollKopf } from '@c4/shared';
import { useEigeneSub, useMitgliederListe } from '../organisator';
import type { BilderZugriff } from './bilderDaten';
import { mitLiveKopf, type DokumentEingabe } from './dokumentDaten';
import { useKategorieNamen } from './useKategorieNamen';

/**
 * Input of `ProtokollDokumentAnsicht` for a loaded protocol: the (live) `inhalt`/`kopf` plus members,
 * the viewer with their current status, image URLs and category names. Shared by the protocol page
 * (editor preview, document view) and the search preview.
 */
export function useDokumentEingabe(
  dto: ProtokollDto,
  inhalt: ProtokollDokument,
  kopf: ProtokollKopf,
  bilder: BilderZugriff,
): DokumentEingabe {
  const eigeneSub = useEigeneSub();
  const mitgliederListe = useMitgliederListe().data;
  // The viewer with their CURRENT status: @mentions of groups are matched against it.
  const ich = useMemo(() => {
    const m = mitgliederListe?.find((x) => x.sub === eigeneSub);
    return m ? { sub: m.sub, status: m.status } : null;
  }, [mitgliederListe, eigeneSub]);
  const kategorien = useKategorieNamen(dto.sitzung.beginn);
  const offiziell = dto.offiziellVon !== null;
  return useMemo(
    () => ({
      protokollId: dto.id,
      inhalt,
      kopf,
      ...mitLiveKopf(dto, kopf),
      sitzung: dto.sitzung,
      naechsteSitzungVorschlag: dto.naechsteSitzungVorschlag,
      mitglieder: mitgliederListe,
      ich,
      bilder: bilder.urls,
      bilderErneuern: bilder.erneuern,
      kategorien,
      offiziell,
    }),
    [inhalt, kopf, dto, mitgliederListe, ich, bilder.urls, bilder.erneuern, kategorien, offiziell],
  );
}
