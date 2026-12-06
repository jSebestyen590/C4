import { Button, Group, Slider, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { formatiereBildFormat, type Seitenverhaeltnis } from '@c4/shared';
import { ZahlFeld } from '../ZahlFeld';
import {
  felderAusFormat,
  formatAusFeldern,
  formatAusSlider,
  SLIDER_MAX,
  SLIDER_MIN,
  SLIDER_SCHRITT,
  sliderAusFormat,
} from './ressourcenLogik';

/**
 * Format of the side image of a QR resource: share of the monitor the image takes (slider, relative to
 * the monitor ratio `verhaeltnis`) or directly width:height; both are coupled.
 */
export function QrSeitenbildFormat({
  format,
  onFormat,
  verhaeltnis,
}: Readonly<{
  format: number;
  onFormat: (format: number) => void;
  verhaeltnis: Seitenverhaeltnis;
}>) {
  const [felder, setFelder] = useState<{ breite: number | string; hoehe: number | string }>(() =>
    felderAusFormat(format),
  );
  const prozent = sliderAusFormat(format, verhaeltnis);

  const vomSlider = (p: number) => {
    const neu = formatAusSlider(p, verhaeltnis);
    setFelder(felderAusFormat(neu));
    onFormat(neu);
  };
  const vonFeldern = (neu: { breite: number | string; hoehe: number | string }) => {
    setFelder(neu);
    const f = formatAusFeldern(neu.breite, neu.hoehe);
    if (f !== null) onFormat(f);
  };

  return (
    <Stack gap="sm">
      <div>
        <Group justify="space-between" mb={4}>
          <Text size="sm" fw={500} id="seitenbild-anteil">
            Anteil Bild
          </Text>
          <Text size="sm" c="dimmed">
            {prozent} % der langen Seite
          </Text>
        </Group>
        <Slider
          min={SLIDER_MIN}
          max={SLIDER_MAX}
          step={SLIDER_SCHRITT}
          value={prozent}
          onChange={vomSlider}
          label={(v) => `${v} %`}
          aria-labelledby="seitenbild-anteil"
          size="lg"
        />
      </div>
      <Group align="flex-end" gap="xs" wrap="nowrap">
        <ZahlFeld
          label="Bildbreite"
          value={felder.breite}
          onChange={(v) => vonFeldern({ ...felder, breite: v })}
          min={1}
          max={50}
          allowDecimal={false}
          style={{ flex: 1 }}
        />
        <Text pb={10} fw={600}>
          :
        </Text>
        <ZahlFeld
          label="Bildhöhe"
          value={felder.hoehe}
          onChange={(v) => vonFeldern({ ...felder, hoehe: v })}
          min={1}
          max={50}
          allowDecimal={false}
          style={{ flex: 1 }}
        />
      </Group>
      <Group justify="space-between" gap="xs">
        <Text size="sm">
          Bildformat: <b>{formatiereBildFormat(format)}</b>
        </Text>
        <Button variant="default" onClick={() => vomSlider(50)}>
          Hälfte
        </Button>
      </Group>
    </Stack>
  );
}
