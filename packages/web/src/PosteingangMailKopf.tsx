import { Button, Paper, Stack, Text, Title } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { Link } from 'react-router-dom';
import { centAnzeigen, datumAnzeigen, type PosteingangDetailDto } from '@c4/shared';
import { formatDatumZeit } from './datum';
import { posteingangPfad } from './posteingangLogik';

/** `Name <adresse>`, just the address or name when one is missing. */
const absenderZeile = (mail: { von: string | null; vonName: string | null } | null): string => {
  if (mail?.vonName && mail.von) return `${mail.vonName} <${mail.von}>`;
  return mail?.vonName ?? mail?.von ?? 'unbekannt';
};

/**
 * Mail header of a Posteingang entry (Von, Eingang, Betreff, invoice summary, .eml download). With `zumEintrag` a link
 * to the Posteingang page is shown (used on the Beleg draft page).
 */
export function PosteingangMailKopf({
  eintrag: e,
  zumEintrag = false,
}: Readonly<{ eintrag: PosteingangDetailDto; zumEintrag?: boolean }>) {
  const mail = e.mail;
  return (
    <Paper withBorder p="md">
      <Stack gap="xs">
        <Title order={4}>Mail</Title>
        <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
          <Text span fw={600}>
            Von:
          </Text>{' '}
          {absenderZeile(mail)}
        </Text>
        <Text size="sm">
          <Text span fw={600}>
            Eingang:
          </Text>{' '}
          {formatDatumZeit(mail?.eingang ?? e.eingang)}
        </Text>
        <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
          <Text span fw={600}>
            Betreff:
          </Text>{' '}
          {mail?.betreff || '–'}
        </Text>
        {e.lieferant && (
          <Text size="sm">
            <Text span fw={600}>
              Rechnung:
            </Text>{' '}
            {e.lieferant}
            {e.rechnungsdatum ? `, ${datumAnzeigen(e.rechnungsdatum)}` : ''}
            {e.betragCent !== null ? `, ${centAnzeigen(e.betragCent)}` : ''}
          </Text>
        )}
        {zumEintrag && (
          <Button
            component={Link}
            to={posteingangPfad(e.id)}
            variant="default"
            style={{ alignSelf: 'flex-start' }}
          >
            Zum Posteingang-Eintrag
          </Button>
        )}
        {e.mailUrl && (
          <Button
            component="a"
            href={e.mailUrl}
            target="_blank"
            rel="noreferrer"
            download="mail.eml"
            variant="default"
            leftSection={<IconDownload size={18} />}
            style={{ alignSelf: 'flex-start' }}
          >
            Original-Mail (.eml) herunterladen
          </Button>
        )}
      </Stack>
    </Paper>
  );
}
