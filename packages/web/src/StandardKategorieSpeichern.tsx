import { ActionIcon, Text } from '@mantine/core';
import { IconDeviceFloppy } from '@tabler/icons-react';
import { useState } from 'react';
import type { BelegWareDto, KontoDto } from '@c4/shared';
import { useAuth } from './auth';
import { BestaetigenDialog } from './BestaetigenDialog';
import { standardKategorieAnbieten, type PostenZeile } from './belegFormular';
import { useWarengruppenKategorien } from './finanzenDaten';
import { useWarengruppeKategorieSpeichern } from './WarengruppeKategorieDialog';

/**
 * Icon next to the Kategorie field of a Ware item: when the chosen Kategorie differs from the one of the Ware's
 * Warengruppe, offers to save it as the group's default (asks first). Renders nothing otherwise.
 */
export function StandardKategorieSpeichern({
  p,
  ware,
  aufwand,
  groesse = 42,
}: Readonly<{
  p: Pick<PostenZeile, 'art' | 'kategorieId'>;
  ware: BelegWareDto | undefined;
  aufwand: readonly KontoDto[];
  /** Icon size (px); 42 on the phone card, smaller in the table. */
  groesse?: number;
}>) {
  const { can } = useAuth();
  if (!can('finanzen:buchen') || !standardKategorieAnbieten(p, ware)) return null;
  return <Symbol p={p} ware={ware!} aufwand={aufwand} groesse={groesse} />;
}

function Symbol({
  p,
  ware,
  aufwand,
  groesse,
}: Readonly<{
  p: Pick<PostenZeile, 'kategorieId'>;
  ware: BelegWareDto;
  aufwand: readonly KontoDto[];
  groesse: number;
}>) {
  const [offen, setOffen] = useState(false);
  const gruppen = useWarengruppenKategorien();
  const speichern = useWarengruppeKategorieSpeichern();
  const gruppe = gruppen.data?.find((g) => g.id === ware.warengruppeId)?.name ?? 'der Ware';
  const kategorie = aufwand.find((k) => k.id === p.kategorieId)?.name ?? '';
  return (
    <>
      <ActionIcon
        variant="default"
        size={groesse}
        aria-label="Als Standardkategorie der Warengruppe speichern"
        title="Als Standardkategorie der Warengruppe speichern"
        onClick={() => setOffen(true)}
      >
        <IconDeviceFloppy size={18} />
      </ActionIcon>
      {offen && (
        <BestaetigenDialog
          titel="Standardkategorie speichern"
          bestaetigenText="Speichern"
          color="blue"
          onClose={() => setOffen(false)}
          onBestaetigt={async () => {
            await speichern.mutateAsync({ id: ware.warengruppeId, kategorieId: p.kategorieId });
          }}
        >
          <Text>
            Soll {kategorie} als Standardkategorie der Warengruppe {gruppe} hinterlegt werden?
          </Text>
        </BestaetigenDialog>
      )}
    </>
  );
}
