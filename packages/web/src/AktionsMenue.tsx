import { ActionIcon, Box, Button, Group, Menu, Text } from '@mantine/core';
import { IconDots, IconEdit } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export interface Aktion {
  text: string;
  /** Small gray subtitle below the text. */
  beschreibung?: string;
  icon: ReactNode;
  onClick: () => void;
  color?: string;
  disabled?: boolean;
  /** Entries that do not apply are left out. */
  sichtbar?: boolean;
  /** Main action, listed first where actions are shown as buttons. */
  primaer?: boolean;
  /** Draws a divider above the entry. */
  trenner?: boolean;
}

/** "…" button (44px touch target) opening a menu of actions; renders nothing without any entry. */
export function AktionsMenue({ aktionen, label }: Readonly<{ aktionen: Aktion[]; label: string }>) {
  const sichtbar = aktionen.filter((a) => a.sichtbar !== false);
  if (sichtbar.length === 0) return null;
  return (
    <Menu position="bottom-end" width={260} withinPortal>
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" size={42} aria-label={label}>
          <IconDots size={22} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        {sichtbar.map((a, i) => (
          <div key={a.text}>
            {a.trenner && i > 0 && <Menu.Divider />}
            <Menu.Item
              leftSection={a.icon}
              color={a.color}
              disabled={a.disabled}
              onClick={a.onClick}
              mih={42}
            >
              {a.text}
              {a.beschreibung && (
                <Text size="xs" c="dimmed">
                  {a.beschreibung}
                </Text>
              )}
            </Menu.Item>
          </div>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}

/** The "Bearbeiten" button of a detail page: a link (`to`) or a dialog (`onClick`). */
export type Bearbeiten = { sichtbar?: boolean } & ({ to: string } | { onClick: () => void });

/**
 * Actions in the title row of a detail page: "Bearbeiten" as a button with all other actions in the
 * "…" menu next to it. Without "Bearbeiten" a single action is a button with its text.
 */
export function DetailAktionen({
  bearbeiten,
  aktionen = [],
  label,
}: Readonly<{ bearbeiten?: Bearbeiten; aktionen?: Aktion[]; label: string }>) {
  const sichtbar = aktionen.filter((a) => a.sichtbar !== false);
  const knopf = bearbeiten && bearbeiten.sichtbar !== false ? bearbeiten : null;
  if (!knopf && sichtbar.length === 0) return null;

  const einzeln = !knopf && sichtbar.length === 1 ? sichtbar[0] : null;
  const gemeinsam = {
    size: 'md',
    variant: 'default',
    leftSection: <IconEdit size={18} />,
  } as const;
  return (
    <Group gap="xs" wrap="nowrap" ml="auto" style={{ flexShrink: 0 }}>
      {knopf &&
        ('to' in knopf ? (
          <Button {...gemeinsam} component={Link} to={knopf.to}>
            Bearbeiten
          </Button>
        ) : (
          <Button {...gemeinsam} onClick={knopf.onClick}>
            Bearbeiten
          </Button>
        ))}
      {einzeln ? (
        <Button
          size="md"
          variant={einzeln.color === 'red' ? 'light' : 'default'}
          color={einzeln.color}
          leftSection={einzeln.icon}
          disabled={einzeln.disabled}
          onClick={einzeln.onClick}
        >
          {einzeln.text}
        </Button>
      ) : (
        <AktionsMenue aktionen={sichtbar} label={label} />
      )}
    </Group>
  );
}

/** Title block and actions of a detail page; on phones the actions wrap below a long title. */
export function TitelZeile({
  children,
  aktionen,
}: Readonly<{ children: ReactNode; aktionen: ReactNode }>) {
  return (
    <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs">
      <Box style={{ flex: '1 1 auto', minWidth: 0, maxWidth: '100%' }}>{children}</Box>
      {aktionen}
    </Group>
  );
}
