import {
  Alert,
  AppShell,
  Avatar,
  Box,
  Badge,
  ActionIcon,
  Burger,
  Button,
  Group,
  Indicator,
  Menu,
  NavLink,
  Text,
  UnstyledButton,
  type MantineColorScheme,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core';
import { useDisclosure, useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  IconBeer,
  IconBook,
  IconReceipt,
  IconBell,
  IconChevronDown,
  IconGavel,
  IconBriefcase,
  IconChecklist,
  IconMessages,
  IconConfetti,
  IconCalendar,
  IconNotes,
  IconUserCheck,
  IconPhoto,
  IconPresentation,
  IconCheck,
  IconCoin,
  IconHistory,
  IconDeviceDesktop,
  IconBuildingWarehouse,
  IconKey,
  IconListCheck,
  IconArrowsExchange,
  IconBox,
  IconDiscount,
  IconDeviceTv,
  IconPackage,
  IconLogout,
  IconMessageReport,
  IconTimeline,
  IconMoon,
  IconListDetails,
  IconSchool,
  IconSun,
  IconUser,
  IconUsersGroup,
  IconShare,
  IconWifiOff,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { unwrap, useApi } from './api';
import logo from './assets/favicon.png';
import logoDunkel from './assets/logo-dunkel.png';
import { usePushGelesenParam, useUngelesen } from './benachrichtigungVerlauf';
import { useAuth } from './auth';
import { FinanzenUntermenue } from './FinanzenUntermenue';
import { aktivesKind, kindAktiv, navSichtbar, pfadAktiv, type NavEintrag } from './navigation';
import { PullToRefresh } from './PullToRefresh';
import { useOnline } from './useOnline';
import { ortMerken } from './zurueckVerlauf';
import { mitgliederKeys } from './queryKeys';

const FARBMODI: { wert: MantineColorScheme; text: string; icon: ReactNode }[] = [
  { wert: 'light', text: 'Hell', icon: <IconSun size={18} /> },
  { wert: 'dark', text: 'Dunkel', icon: <IconMoon size={18} /> },
  { wert: 'auto', text: 'Systemeinstellung', icon: <IconDeviceDesktop size={18} /> },
];

/** Shares the current page via the system share sheet (needed in the installed PWA, which has no browser UI). */
function TeilenKnopf() {
  async function teilen() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: document.title, url });
      } catch (e) {
        if ((e as Error).name !== 'AbortError') {
          notifications.show({ color: 'red', message: 'Teilen hat nicht geklappt.' });
        }
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      notifications.show({ color: 'green', message: 'Link in die Zwischenablage kopiert.' });
    } catch {
      notifications.show({ color: 'red', message: 'Link konnte nicht kopiert werden.' });
    }
  }
  return (
    <ActionIcon variant="subtle" size={42} radius="xl" aria-label="Seite teilen" onClick={teilen}>
      <IconShare size={22} />
    </ActionIcon>
  );
}

/** Own profile picture in the header; opens the menu with the profile link and the light/dark/system choice. */
function ProfilMenue() {
  const api = useApi();
  const { can } = useAuth();
  const darfProfil = can('profil:bearbeiten');
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const me = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: mitgliederKeys.me,
    queryFn: async () => unwrap(await api.me.$get()),
  });
  const mitglied = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: mitgliederKeys.mitglied,
    enabled: darfProfil,
    queryFn: async () => {
      const res = await api.me.mitglied.$get();
      if (res.status === 404) return null;
      if (!res.ok) throw new Error('Profil konnte nicht geladen werden');
      return res.json();
    },
  });
  const ungelesen = useUngelesen(darfProfil).data ?? 0;
  return (
    <Menu position="bottom-end" width={280}>
      <Menu.Target>
        <UnstyledButton
          aria-label={ungelesen > 0 ? `Profilmenü, ${ungelesen} ungelesen` : 'Profilmenü'}
          style={{ lineHeight: 0 }}
          p={1}
        >
          <Indicator
            label={ungelesen > 99 ? '99+' : ungelesen}
            disabled={ungelesen === 0}
            color="red"
            size={18}
            offset={4}
            withBorder
          >
            <Avatar
              src={mitglied.data?.profilbildUrl}
              name={me.data?.preferredUsername}
              color="initials"
              size={40}
              radius="xl"
              alt=""
            />
          </Indicator>
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        {darfProfil && (
          <Menu.Item component={Link} to="/profil" leftSection={<IconUser size={18} />} py="sm">
            Mein Profil
          </Menu.Item>
        )}
        {darfProfil && (
          <Menu.Item
            component={Link}
            to="/benachrichtigungen"
            leftSection={<IconBell size={18} />}
            py="sm"
          >
            Benachrichtigungen
          </Menu.Item>
        )}
        {darfProfil && (
          <Menu.Item
            component={Link}
            to="/benachrichtigungen/verlauf"
            leftSection={<IconHistory size={18} />}
            rightSection={
              ungelesen > 0 ? (
                <Badge color="red" size="sm" circle={ungelesen < 10} style={{ flexShrink: 0 }}>
                  {ungelesen > 99 ? '99+' : ungelesen}
                </Badge>
              ) : undefined
            }
            py="sm"
          >
            Benachrichtigungsverlauf
          </Menu.Item>
        )}
        <Text size="xs" c="dimmed" px="sm" pt="xs" pb={4}>
          Darstellung
        </Text>
        {FARBMODI.map(({ wert, text, icon }) => (
          <Menu.Item
            key={wert}
            closeMenuOnClick={false}
            leftSection={icon}
            rightSection={colorScheme === wert ? <IconCheck size={18} /> : undefined}
            aria-current={colorScheme === wert}
            onClick={() => setColorScheme(wert)}
            py="sm"
          >
            {text}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}

/**
 * Collapsible navigation entry with children (e.g. "Sitzungen" > Protokolle, Themen). A click on the label goes
 * to the group's own page or else its first child and opens the group; only the chevron toggles it. Open while a child is the current page
 * (until the user toggles it by hand; the next navigation resets that).
 */
function NavGruppe({
  eintrag,
  pathname,
  search,
  onNavigiert,
  zusatz,
}: Readonly<{
  eintrag: NavEintrag<ReactNode>;
  pathname: string;
  search: string;
  onNavigiert: () => void;
  /** Further entries below the children. */
  zusatz?: ReactNode;
}>) {
  const navigate = useNavigate();
  const aktivesKindTo = aktivesKind(eintrag.kinder, pathname, search);
  // A group with a page of its own (Kalender, Lager, Finanzen) is also active on that page.
  const aktiv = pfadAktiv(pathname, eintrag.to) || kindAktiv(eintrag, pathname, search);
  // The hand-set state counts for the page it was set on only.
  const [manuell, setManuellRoh] = useState<{ pfad: string; offen: boolean } | null>(null);
  const setManuell = (offen: boolean) => setManuellRoh({ pfad: pathname, offen });
  const offen = manuell?.pfad === pathname ? manuell.offen : aktiv;
  return (
    <NavLink
      component={Link}
      to={eintrag.to}
      label={eintrag.label}
      leftSection={eintrag.icon}
      active={aktiv}
      variant="subtle"
      opened={offen}
      py="sm"
      childrenOffset={28}
      onClick={() => {
        // Not the default toggle: the label navigates and opens, the chevron only toggles.
        navigate(eintrag.to);
        setManuell(true);
        onNavigiert();
      }}
      rightSection={
        <Box
          component="span"
          role="button"
          tabIndex={0}
          aria-label={`${eintrag.label} ${offen ? 'zuklappen' : 'aufklappen'}`}
          aria-expanded={offen}
          onClick={(e: MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
            setManuell(!offen);
          }}
          onKeyDown={(e: KeyboardEvent) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            e.stopPropagation();
            setManuell(!offen);
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 42,
            height: 42,
            margin: '-12px -12px -12px 0',
          }}
        >
          <IconChevronDown
            size={18}
            style={{
              transform: offen ? 'rotate(180deg)' : undefined,
              transition: 'transform 150ms ease',
            }}
          />
        </Box>
      }
      // The built-in chevron would rotate on top of ours.
      disableRightSectionRotation
    >
      {eintrag.kinder?.map((k) => (
        <NavLink
          key={k.to}
          component={Link}
          to={k.to}
          label={k.label}
          leftSection={k.icon}
          active={k.to === aktivesKindTo}
          onClick={onNavigiert}
          py="sm"
        />
      ))}
      {zusatz}
    </NavLink>
  );
}

/**
 * Mobile-first shell: header + burger-toggled navbar below `md`, persistent sidebar from `md` up.
 * Logout lives at the bottom of the sidebar; tablets (xs to md) also get it in the header.
 */
export function AppLayout({ children }: Readonly<{ children: ReactNode }>) {
  const { user, can, logout } = useAuth();
  const location = useLocation();
  const { pathname } = location;
  // Runs during render so the pages' back links (rendered below) already see this navigation.
  ortMerken(location, useNavigationType());
  usePushGelesenParam();
  const [opened, { toggle, close }] = useDisclosure(false);
  const mobil = useMediaQuery('(max-width: 61.99em)');
  const menueOffen = opened && !!mobil;

  // Keep the page behind the open mobile menu from scrolling.
  useEffect(() => {
    if (!menueOffen) return;
    const alt = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = alt;
    };
  }, [menueOffen]);
  // Any navigation (sidebar, profile menu, in-page links) closes the mobile menu.
  useEffect(close, [pathname, close]);
  const farbschema = useComputedColorScheme('light');
  const online = useOnline();

  const links = navSichtbar<ReactNode>([
    {
      to: '/kalender',
      label: 'Kalender',
      icon: <IconCalendar size={20} />,
      show: can('kalender:lesen'),
      kinder: [
        {
          to: '/privatpartys',
          label: 'Privatpartys',
          icon: <IconConfetti size={18} />,
          show: can('privatpartys:verwalten'),
        },
      ],
    },
    {
      label: 'Sitzungen',
      icon: <IconPresentation size={20} />,
      show: true,
      kinder: [
        {
          to: '/protokolle',
          label: 'Protokolle',
          icon: <IconNotes size={18} />,
          show: can('protokolle:lesen'),
        },
        {
          to: '/beschluesse',
          label: 'Beschlüsse',
          icon: <IconGavel size={18} />,
          show: can('protokolle:lesen'),
        },
        {
          to: '/wahlen',
          label: 'Wahlen',
          icon: <IconUserCheck size={18} />,
          show: can('protokolle:lesen'),
        },
        {
          to: '/themen',
          label: 'Themen',
          icon: <IconMessages size={18} />,
          show: can('protokolle:lesen'),
        },
        { to: '/todos', label: 'Todos', icon: <IconChecklist size={18} />, show: !!user },
      ],
    },
    {
      to: '/umfragen',
      label: 'Umfragen',
      icon: <IconListCheck size={20} />,
      show: can('umfragen:lesen'),
    },
    {
      to: '/schluessel',
      label: 'Schlüssel',
      icon: <IconKey size={20} />,
      show: can('schluessel:lesen'),
    },
    {
      to: '/lager',
      label: 'Lager',
      icon: <IconBuildingWarehouse size={20} />,
      show: can('waren:lesen'),
      kinder: [
        {
          to: '/inventar',
          label: 'Inventar',
          icon: <IconBox size={18} />,
          show: can('inventar:lesen'),
        },
        {
          to: '/inventar?ansicht=verliehen',
          label: 'Verleih',
          icon: <IconArrowsExchange size={18} />,
          show: can('inventar:lesen'),
        },
        { to: '/waren', label: 'Waren', icon: <IconPackage size={18} />, show: can('waren:lesen') },
        {
          to: '/angebote',
          label: 'Angebote',
          icon: <IconDiscount size={18} />,
          show: can('angebote:lesen'),
        },
      ],
    },
    {
      to: '/finanzen',
      label: 'Finanzen',
      icon: <IconCoin size={20} />,
      show: can('finanzen:lesen'),
      kinder: [
        { to: '/buch', label: 'Mein Buch', icon: <IconBook size={18} />, show: can('buch:lesen') },
        {
          to: '/belege',
          label: 'Meine Belege',
          icon: <IconReceipt size={18} />,
          show: can('belege:einreichen'),
        },
      ],
    },
    {
      to: '/mitglieder',
      label: 'Mitglieder',
      icon: <IconUsersGroup size={20} />,
      show: can('mitglieder:lesen'),
    },
    {
      to: '/historie',
      label: 'Historie',
      icon: <IconTimeline size={20} />,
      show: can('mitglieder:lesen'),
    },
    {
      to: '/bilder',
      label: 'Bilder',
      icon: <IconPhoto size={20} />,
      show: can('bilder:lesen'),
    },
    {
      to: '/schulungen',
      label: 'Schulungen',
      icon: <IconSchool size={20} />,
      show: can('profil:bearbeiten'),
    },
    {
      to: '/anleitungen',
      label: 'Anleitungen',
      icon: <IconListDetails size={20} />,
      show: can('anleitungen:lesen'),
    },
    {
      to: '/posten',
      label: 'Posten',
      icon: <IconBriefcase size={20} />,
      show: can('posten:lesen'),
    },
    {
      to: '/monitor',
      label: 'Monitor',
      icon: <IconDeviceTv size={20} />,
      show: can('monitor:verwalten'),
    },
    {
      to: '/trichter',
      label: 'Trichter',
      icon: <IconBeer size={20} />,
      show: can('trichter:lesen'),
    },
    {
      to: '/feedback',
      label: 'Feedback',
      icon: <IconMessageReport size={20} />,
      show: !!user,
    },
  ]);

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: 'md', collapsed: { mobile: !opened, desktop: !user } }}
      padding="md"
    >
      <PullToRefresh />
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group wrap="nowrap">
            {user && (
              <Burger
                opened={opened}
                onClick={toggle}
                hiddenFrom="md"
                size="sm"
                w={42}
                h={42}
                aria-label="Menü"
              />
            )}
            <UnstyledButton
              component={Link}
              to="/kalender"
              aria-label="C4 – zu den Events"
              lh={0}
              mih={42}
              miw={42}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <img
                // In dark mode the stairs and the shadow are white instead of black.
                src={farbschema === 'dark' ? logoDunkel : logo}
                alt="C4"
                height={40}
                width={40}
                style={{ display: 'block' }}
              />
            </UnstyledButton>
          </Group>
          {user && (
            <Group gap="xs" wrap="nowrap">
              <Button
                variant="subtle"
                size="sm"
                leftSection={<IconLogout size={18} />}
                onClick={logout}
                visibleFrom="xs"
                hiddenFrom="md"
              >
                Abmelden
              </Button>
              <ActionIcon
                component={Link}
                to="/feedback/neu"
                state={{ seite: pathname + location.search }}
                variant="subtle"
                size={42}
                radius="xl"
                aria-label="Feedback geben"
                onClick={close}
              >
                <IconMessageReport size={22} />
              </ActionIcon>
              <TeilenKnopf />
              <ProfilMenue />
            </Group>
          )}
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="sm">
        <AppShell.Section
          grow
          mih={0}
          style={{
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {links.map((l) => {
            // The Finanzen pages as a second level, desktop only (the burger menu stays short).
            const zusatz =
              l.to === '/finanzen' && mobil === false && can('finanzen:lesen') ? (
                <FinanzenUntermenue pathname={pathname} search={location.search} />
              ) : undefined;
            return l.kinder || zusatz ? (
              <NavGruppe
                key={l.label}
                eintrag={l}
                pathname={pathname}
                search={location.search}
                onNavigiert={close}
                zusatz={zusatz}
              />
            ) : (
              <NavLink
                key={l.to}
                component={Link}
                to={l.to}
                label={l.label}
                leftSection={l.icon}
                active={pfadAktiv(pathname, l.to)}
                onClick={close}
                py="sm"
              />
            );
          })}
        </AppShell.Section>
        <AppShell.Section>
          <NavLink
            label="Abmelden"
            leftSection={<IconLogout size={20} />}
            onClick={logout}
            py="sm"
          />
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main>
        {!online && (
          <Alert
            color="yellow"
            variant="light"
            radius={0}
            py="xs"
            mx="calc(var(--mantine-spacing-md) * -1)"
            mt="calc(var(--mantine-spacing-md) * -1)"
            mb="md"
            role="status"
            icon={<IconWifiOff size={18} />}
          >
            Keine Verbindung – Änderungen werden nicht gespeichert.
          </Alert>
        )}
        {children}
      </AppShell.Main>
    </AppShell>
  );
}
