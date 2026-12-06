import { Box, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import {
  MONITOR_QR_ECKEN_PUNKT,
  MONITOR_QR_ECKEN_PUNKT_LABELS,
  MONITOR_QR_ECKEN_QUADRAT,
  MONITOR_QR_ECKEN_QUADRAT_LABELS,
  MONITOR_QR_PUNKTE,
  MONITOR_QR_PUNKTE_LABELS,
  type MonitorQrStil,
} from '@c4/shared';
import { MonitorQrCode } from './MonitorQrCode';

const BEISPIEL = 'C4 Leipzig';

function Gruppe<K extends keyof MonitorQrStil>({
  titel,
  feld,
  werte,
  labels,
  stil,
  onChange,
}: Readonly<{
  titel: string;
  feld: K;
  werte: readonly MonitorQrStil[K][];
  labels: Record<MonitorQrStil[K], string>;
  stil: MonitorQrStil;
  onChange: (stil: MonitorQrStil) => void;
}>) {
  return (
    <Stack gap={4}>
      <Text size="sm" fw={500} id={`qr-stil-${feld}`}>
        {titel}
      </Text>
      <SimpleGrid
        cols={{ base: 3, sm: 6 }}
        spacing="xs"
        role="radiogroup"
        aria-labelledby={`qr-stil-${feld}`}
      >
        {werte.map((wert) => {
          const aktiv = stil[feld] === wert;
          return (
            <UnstyledButton
              key={wert}
              role="radio"
              aria-checked={aktiv}
              aria-label={labels[wert]}
              onClick={() => onChange({ ...stil, [feld]: wert })}
              p={6}
              style={{
                border: `2px solid ${aktiv ? 'var(--mantine-primary-color-filled)' : 'var(--mantine-color-default-border)'}`,
                borderRadius: 'var(--mantine-radius-sm)',
                minHeight: 42,
                textAlign: 'center',
              }}
            >
              <Box mx="auto" style={{ width: '100%', maxWidth: 72, aspectRatio: '1 / 1' }}>
                <MonitorQrCode
                  qr={{
                    inhalt: BEISPIEL,
                    bildFormat: null,
                    logo: 'keins',
                    logoUrl: null,
                    stil: { ...stil, [feld]: wert },
                  }}
                />
              </Box>
              <Text size="xs" mt={4} fw={aktiv ? 600 : 400}>
                {labels[wert]}
              </Text>
            </UnstyledButton>
          );
        })}
      </SimpleGrid>
    </Stack>
  );
}

/** Style of the QR code: dots, corner squares and corner dots, each with a small preview per option. */
export function QrStilAuswahl({
  stil,
  onChange,
}: Readonly<{ stil: MonitorQrStil; onChange: (stil: MonitorQrStil) => void }>) {
  return (
    <Stack gap="sm">
      <Gruppe
        titel="Punkte"
        feld="punkte"
        werte={MONITOR_QR_PUNKTE}
        labels={MONITOR_QR_PUNKTE_LABELS}
        stil={stil}
        onChange={onChange}
      />
      <Gruppe
        titel="Eckquadrate"
        feld="eckenQuadrat"
        werte={MONITOR_QR_ECKEN_QUADRAT}
        labels={MONITOR_QR_ECKEN_QUADRAT_LABELS}
        stil={stil}
        onChange={onChange}
      />
      <Gruppe
        titel="Eckpunkte"
        feld="eckenPunkt"
        werte={MONITOR_QR_ECKEN_PUNKT}
        labels={MONITOR_QR_ECKEN_PUNKT_LABELS}
        stil={stil}
        onChange={onChange}
      />
    </Stack>
  );
}
