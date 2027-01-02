# Anleitungen

Schritt-für-Schritt-Anleitungen des Vereins (z. B. „Zapfanlage reinigen“) mit Titel, Beschreibung und Schritten aus formatiertem Text und Bildern. Eigene Seite `/anleitungen` (Navigation „Anleitungen“), dazu ein Lesemodus für das Handy.

## Überblick

Eine Anleitung hat Titel, Beschreibung und bis zu 50 Schritte (je Schritt: optionaler Titel, Rich-Text, bis zu 10 Bilder). Alle angemeldeten Mitglieder lesen, Anwärter:innen, Mitglieder und EMs schreiben. Der Lesemodus zeigt einen Schritt je Bildschirm als Vollbild-Overlay.

Abschnitte: Rechte, Datenmodell, Bilder, Lesemodus, Dateien, Seiten und API

## Rechte

- `anleitungen:lesen`: alle Status inklusive `extern` (Liste, Übersicht, Lesemodus).
- `anleitungen:schreiben`: `anwaerter`, `mitglied`, `em` (nicht `extern`); anlegen, bearbeiten, löschen. Beide Rechte stehen auch in `POSTEN_RECHTE`, ein Posten kann sie also vergeben.
- Ohne `anleitungen:schreiben` fehlen im Web die Knöpfe „Anleitung anlegen“, „Bearbeiten“ und „Löschen“.

## Datenmodell

Migrationen `0324`–`0326` (drei Dateien, weil je Datei ein Statement; Schema in `packages/api/src/db/schema.ts`):

- `anleitungen`: `id`, `titel` (max. 200), `beschreibung` (max. 2000, darf leer sein), Erstellung/Änderung (`geaendert_am`).
- `anleitung_schritte`: `anleitung_id` (weicher Verweis, keine Fremdschlüssel wegen DSQL), `position`, `titel`, `inhalt` (TipTap-JSON als `text`), `bilder` (JSON-Array der S3-Keys als `text`); Index über `anleitung_id`.
- Limits: 50 Schritte je Anleitung, 10 Bilder je Schritt.
- Speichern ersetzt alle Schritte (`PUT`). Der Client schickt `geaendertAm` mit; hat sich die Anleitung inzwischen geändert, antwortet das API mit 409 („Inzwischen geändert“, Web: Hinweis zum Neuladen).

## Bilder

- Upload wie bei Protokollen: `POST /api/anleitungen/:id/bilder` liefert eine presigned URL, der Browser skaliert (`bildSkalieren`, JPEG, 2000 px) und lädt per `bildPut` hoch (`packages/web/src/bildLogik.ts`). Max. 5 MB.
- Ablage im Profilbilder-Bucket unter `anleitungsbilder/<id>/<uuid>.jpg`; Logik in `anleitungsbilder.ts` über das parametrisierte `createPrefixBilder` aus `protokollbilder.ts` (siehe [protokolle/ansicht-pdf.md](./protokolle/ansicht-pdf.md#bilder)).
- `PUT` löscht Bilder, die nach dem Speichern in keinem Schritt mehr stehen; `DELETE` löscht den ganzen Prefix. Hochgeladene, aber nie gespeicherte Bilder bleiben bis zum Löschen der Anleitung liegen.

## Lesemodus

`/anleitungen/:id/lesen`, ein Overlay (`zIndex` 150) über `AppLayout`, damit Kopfleiste und Navigation verschwinden; Login ist nötig, deshalb nicht außerhalb von `App`.

- Ein Schritt je Bildschirm; Weiter/Zurück per Buttons, Wischen oder Pfeiltasten, Escape schließt. Der Schritt steht in der URL (`?schritt=`, ab 1), damit Neuladen und Zurück passen.
- Body-Scroll gesperrt, `role="dialog"` (so ignoriert `PullToRefresh` das Overlay), Bildschirm bleibt per Wake Lock an (wenn der Browser es kann).
- Tipp auf ein Bild öffnet es als Vollbild (`Modal fullScreen`). Bilder sind zoombar (`ZoomBild`): im Lesemodus per Pinch innerhalb ihres Rahmens (der Text zoomt nicht mit), im Vollbild zusätzlich per Mausrad/Doppeltipp und Verschieben, nur innerhalb des Modal-Bodys. Bei Zoom 1 scrollt ein Finger die Seite und wischt zwischen Schritten; ist ein Foto gezoomt, verschiebt der Finger das Foto und das Schritt-Wischen ist aus. Beim Schrittwechsel sind alle Fotos wieder auf Zoom 1.
- History: Schrittwechsel ersetzen den URL-Eintrag (`replace`), erzeugen also keine History-Einträge. Die Übersicht öffnet den Lesemodus mit `state.vonUebersicht`; Schließen (X, Escape, „Fertig“) macht dann `navigate(-1)`, sonst (Deep-Link) `navigate(anleitungLink, { replace: true })`. Browser-Zurück führt so nie wieder in den Lesemodus.
- Logik ohne UI in `lesemodusLogik.ts`.

## Dateien

| Bereich | Dateien                                                                                                                                                                                                                                                                      |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API     | `packages/api/src/anleitungen.ts` (Store), `anleitungsbilder.ts`, Routen in `routes/anleitungen.ts`                                                                                                                                                                          |
| Shared  | `anleitungen.ts` (Schemas, DTOs, Limits), Rechte in `roles.ts`                                                                                                                                                                                                               |
| Web     | `pages/AnleitungenPage.tsx`, `AnleitungNeuPage.tsx`, `AnleitungPage.tsx`, `AnleitungBearbeitenPage.tsx`, `AnleitungLesenPage.tsx`; `RichTextEditor.tsx` (`RichTextEditor`, `RichTextAnzeige`); `anleitungDaten.ts`, `anleitungLogik.ts`, `lesemodusLogik.ts`, `bildLogik.ts` |

## Seiten und API

| Seite                         | Inhalt                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------- |
| `/anleitungen`                | Liste mit Suche (Karten am Handy)                                                |
| `/anleitungen/neu`            | Formular: Titel, Beschreibung, Schritte (Rich-Text, Bilder, Reihenfolge per ↑/↓) |
| `/anleitungen/:id`            | Übersicht mit Schritten, „Lesen“, „Bearbeiten“, „Löschen“ (`BestaetigenDialog`)  |
| `/anleitungen/:id/bearbeiten` | wie Neu, mit Konfliktprüfung über `geaendertAm`                                  |
| `/anleitungen/:id/lesen`      | Lesemodus (siehe oben)                                                           |

API (`routes/anleitungen.ts`): `GET /api/anleitungen`, `GET /api/anleitungen/:id` (lesen); `POST /api/anleitungen`, `PUT /api/anleitungen/:id`, `DELETE /api/anleitungen/:id`, `POST /api/anleitungen/:id/bilder` (schreiben).

Der Editor ist ein schlanker TipTap-Editor (StarterKit und Link; Toolbar Fett, Kursiv, Listen, Link), unabhängig vom Protokoll-Editor.
