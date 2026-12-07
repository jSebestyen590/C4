import { z } from 'zod';
import type { MitgliedStatus } from './status';

/** Cognito groups. Only the administrator lives there; everything else follows the member status. */
export const ROLES = ['admin'] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

export const PERMISSIONS = [
  'users:manage',
  'content:read',
  'mitglieder:lesen',
  'profil:bearbeiten',
  'posten:lesen',
  'posten:bearbeiten',
  'waren:lesen',
  'bestand:buchen',
  'waren:verwalten',
  'inventar:lesen',
  'inventar:umraeumen',
  'inventar:verwalten',
  'kalender:lesen',
  'events:verwalten',
  'kalender:einrichten',
  'schluessel:lesen',
  'schluessel:verwalten',
  'umfragen:lesen',
  'umfragen:verwalten',
  'trichter:lesen',
  'trichter:verwalten',
  'bilder:lesen',
  'protokolle:lesen',
  'protokolle:schreiben',
  'anleitungen:lesen',
  'anleitungen:schreiben',
  'themen:verwalten',
  'privatpartys:verwalten',
  'schulungen:verwalten',
  'buch:lesen',
  'kasse:zaehlen',
  'belege:einreichen',
  'finanzen:lesen',
  'finanzen:buchen',
  'finanzen:verwalten',
  'finanzen:pruefen',
  'rechte:vergeben',
  'feedback:verwalten',
  'monitor:verwalten',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Permissions an admin may attach to a Posten; whoever currently holds the Posten gets them. */
export const POSTEN_RECHTE = [
  'users:manage',
  'posten:bearbeiten',
  'waren:verwalten',
  'inventar:verwalten',
  'events:verwalten',
  'kalender:einrichten',
  'schluessel:verwalten',
  'umfragen:verwalten',
  'trichter:verwalten',
  'protokolle:schreiben',
  'themen:verwalten',
  'privatpartys:verwalten',
  'schulungen:verwalten',
  'finanzen:lesen',
  'finanzen:buchen',
  'finanzen:verwalten',
  'finanzen:pruefen',
  'rechte:vergeben',
  'feedback:verwalten',
  'monitor:verwalten',
] as const satisfies readonly Permission[];
export type PostenRecht = (typeof POSTEN_RECHTE)[number];

/** German label of each permission (web UI and push texts). */
export const PERMISSION_LABELS: Record<Permission, string> = {
  'users:manage': 'Benutzer verwalten',
  'content:read': 'Inhalte lesen',
  'mitglieder:lesen': 'Mitglieder ansehen',
  'profil:bearbeiten': 'Eigenes Profil bearbeiten',
  'posten:lesen': 'Posten ansehen',
  'posten:bearbeiten': 'Posten bearbeiten',
  'waren:lesen': 'Waren ansehen',
  'bestand:buchen': 'Bestand buchen',
  'waren:verwalten': 'Waren verwalten',
  'inventar:lesen': 'Inventar ansehen',
  'inventar:umraeumen': 'Inventar umräumen und verleihen',
  'inventar:verwalten': 'Inventar verwalten',
  'kalender:lesen': 'Kalender ansehen',
  'events:verwalten': 'Events verwalten',
  'kalender:einrichten': 'Kalender einrichten',
  'schluessel:lesen': 'Schlüssel ansehen und übergeben',
  'schluessel:verwalten': 'Schlüssel verwalten',
  'umfragen:lesen': 'Umfragen ansehen, erstellen und abstimmen',
  'umfragen:verwalten': 'Alle Umfragen verwalten',
  'trichter:lesen': 'Trichter sehen und Durchgänge eintragen',
  'trichter:verwalten': 'Trichter verwalten',
  'bilder:lesen': 'Bilder ansehen und Ordner anlegen',
  'protokolle:lesen': 'Protokolle lesen',
  'protokolle:schreiben': 'Protokolle schreiben',
  'anleitungen:lesen': 'Anleitungen lesen',
  'anleitungen:schreiben': 'Anleitungen anlegen, bearbeiten und löschen',
  'themen:verwalten': 'Themen verwalten',
  'privatpartys:verwalten': 'Privatpartys verwalten',
  'schulungen:verwalten': 'Schulungen verwalten',
  'feedback:verwalten': 'Feedback verwalten',
  'monitor:verwalten': 'Monitor verwalten',
  'buch:lesen': 'Eigenes Buch lesen',
  'kasse:zaehlen': 'Kasse zählen',
  'belege:einreichen': 'Belege einreichen',
  'finanzen:lesen': 'Finanzen lesen',
  'finanzen:buchen': 'Finanzen buchen',
  'finanzen:verwalten': 'Finanzen verwalten',
  'finanzen:pruefen': 'Finanzen prüfen',
  'rechte:vergeben': 'Rechte vergeben',
};

/** Extra permissions of a Cognito group, on top of those of the member's status. */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: [
    'users:manage',
    'posten:bearbeiten',
    'waren:verwalten',
    'inventar:verwalten',
    'events:verwalten',
    'kalender:einrichten',
    'schluessel:verwalten',
    'umfragen:verwalten',
    'trichter:verwalten',
    'protokolle:schreiben',
    'themen:verwalten',
    'privatpartys:verwalten',
    'schulungen:verwalten',
    'finanzen:lesen',
    'finanzen:buchen',
    'finanzen:verwalten',
    'finanzen:pruefen',
    'rechte:vergeben',
    'feedback:verwalten',
    'monitor:verwalten',
  ],
};

/** What a member may do, derived from their status (maintained by admins in the member profile). */
export const STATUS_PERMISSIONS: Record<MitgliedStatus, readonly Permission[]> = {
  anwaerter: [
    'content:read',
    'mitglieder:lesen',
    'profil:bearbeiten',
    'posten:lesen',
    'waren:lesen',
    'bestand:buchen',
    'inventar:lesen',
    'inventar:umraeumen',
    'kalender:lesen',
    'schluessel:lesen',
    'umfragen:lesen',
    'trichter:lesen',
    'bilder:lesen',
    'protokolle:lesen',
    'buch:lesen',
    'kasse:zaehlen',
    'belege:einreichen',
    'anleitungen:lesen',
    'anleitungen:schreiben',
  ],
  extern: [
    'content:read',
    'mitglieder:lesen',
    'profil:bearbeiten',
    'posten:lesen',
    'waren:lesen',
    'bestand:buchen',
    'inventar:lesen',
    'inventar:umraeumen',
    'kalender:lesen',
    'schluessel:lesen',
    'umfragen:lesen',
    'trichter:lesen',
    'bilder:lesen',
    'protokolle:lesen',
    'buch:lesen',
    'kasse:zaehlen',
    'belege:einreichen',
    'anleitungen:lesen',
  ],
  mitglied: [
    'content:read',
    'mitglieder:lesen',
    'profil:bearbeiten',
    'posten:lesen',
    'waren:lesen',
    'bestand:buchen',
    'inventar:lesen',
    'inventar:umraeumen',
    'kalender:lesen',
    'schluessel:lesen',
    'umfragen:lesen',
    'trichter:lesen',
    'bilder:lesen',
    'protokolle:lesen',
    'buch:lesen',
    'kasse:zaehlen',
    'belege:einreichen',
    'anleitungen:lesen',
    'anleitungen:schreiben',
  ],
  em: [
    'content:read',
    'mitglieder:lesen',
    'profil:bearbeiten',
    'posten:lesen',
    'waren:lesen',
    'bestand:buchen',
    'inventar:lesen',
    'inventar:umraeumen',
    'kalender:lesen',
    'schluessel:lesen',
    'umfragen:lesen',
    'trichter:lesen',
    'bilder:lesen',
    'protokolle:lesen',
    'buch:lesen',
    'kasse:zaehlen',
    'belege:einreichen',
    'anleitungen:lesen',
    'anleitungen:schreiben',
  ],
};

/**
 * Effective permissions: those of the member's status plus those of their Cognito groups plus
 * `extra` (the permissions of the Posten the member currently holds).
 */
export function permissionsFor(
  groups: readonly string[],
  status: MitgliedStatus,
  extra: readonly Permission[] = [],
): Permission[] {
  const result = new Set<Permission>([...STATUS_PERMISSIONS[status], ...extra]);
  for (const group of groups) {
    ROLE_PERMISSIONS[group as Role]?.forEach((p) => result.add(p));
  }
  return [...result];
}

export function hasPermission(
  groups: readonly string[],
  status: MitgliedStatus,
  permission: Permission,
  extra: readonly Permission[] = [],
): boolean {
  return permissionsFor(groups, status, extra).includes(permission);
}
