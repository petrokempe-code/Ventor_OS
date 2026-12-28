# VENTURE OS – Legal Release Gate

**Status:** Entwurf / Release blockiert  
**Stand:** 28.12.2026  
**Geltungsbereich:** Affiliate-Sparportal „clever sparen“  
**Wichtig:** Dieses Dokument und die HTML-Seiten sind keine Rechtsberatung und keine Freigabe zur Veröffentlichung.

## Artefakte

- `/impressum` – Anbieterkennzeichnung als Vorlage mit Platzhaltern.
- `/datenschutz` – Datenschutzhinweise als technischer Arbeitsentwurf mit ausdrücklich offenen Fakten.
- Beide Seiten enthalten `noindex, nofollow` und einen sichtbaren Entwurfswarnhinweis.
- Die Seiten sind nur auf dem Feature-Branch enthalten. Kein Deployment und keine Veröffentlichung wurde vorgenommen.

## Gesicherte technische Beobachtungen aus dem aktuellen Repository

- Der Kostenrechner berechnet die eingegebenen Werte im Browser; sein JavaScript sendet die Eingabewerte nicht an den Anwendungsserver.
- Der Adminbereich verwendet ein Session-Cookie.
- Die Login-Drosselung verwendet die Verbindungsadresse als zeitlich begrenzten Schlüssel.
- Das Affiliate-Klickereignis speichert Angebotskennung, Seitenpfad und Quellkanal. Die INSERT-Anweisung übergibt keine IP-Adresse, keinen User-Agent und keine Kontaktdaten.
- Partnerangebote bleiben standardmäßig deaktiviert und unveröffentlicht; das öffentliche Angebotssystem ist auf freigegebene Programme beschränkt.

Diese Beobachtungen beschreiben den Anwendungscode, nicht automatisch die gesamte Produktionsverarbeitung durch Host, Reverse Proxy, CDN, Datenbankanbieter oder Drittanbieter.

## Pflichtangaben vor jeder Veröffentlichung

### Anbieterkennzeichnung

- [ ] Vollständiger Name / Firma und tatsächliche Rechtsform
- [ ] Ladungsfähige Anschrift
- [ ] Vertretungsberechtigte Person(en), soweit einschlägig
- [ ] Funktionierende E-Mail-Adresse und geeigneter unmittelbarer Kontaktweg
- [ ] Register, Registergericht und Registernummer, falls vorhanden
- [ ] Umsatzsteuer-ID / Wirtschafts-ID, sofern zugeteilt und anzugeben
- [ ] Aufsichtsbehörde, sofern die konkrete Tätigkeit zulassungspflichtig ist
- [ ] Verantwortliche Person nach § 18 Abs. 2 MStV, falls anwendbar
- [ ] Prüfung der VSBG-Informationspflichten im konkreten Einzelfall

### Datenschutz / technische Verifikation

- [ ] Verantwortlicher, Anschrift und Datenschutzkontakt bestätigt
- [ ] Benennungspflicht / Kontaktdaten Datenschutzbeauftragte Person geprüft
- [ ] Tatsächlichen Hoster, Serverstandort, Datenbankanbieter und Unterauftragnehmer dokumentiert
- [ ] Auftragsverarbeitungsverträge und Drittlandtransfers geprüft
- [ ] Webserver-, Reverse-Proxy-, CDN- und Sicherheitslogs inventarisiert
- [ ] IP-Adressen, User-Agent, Referrer und sonstige Logfelder technisch geprüft
- [ ] Session-Cookie mit Attributen, Laufzeit und produktivem Verhalten geprüft
- [ ] Vollständige Cookie-/Local-Storage-/SDK-Inventur durchgeführt
- [ ] Rechtsgrundlage und Zweck je Verarbeitung dokumentiert
- [ ] Aufbewahrungs- und Löschfristen einschließlich Backups festgelegt
- [ ] Affiliate-Partner, Datenempfänger, Trackingparameter und Partner-Datenschutzhinweise je Programm geprüft
- [ ] Drittlandübermittlungen und geeignete Garantien bewertet
- [ ] Rechteprozess, Kontaktadresse und zuständige Aufsichtsbehörde geprüft
- [ ] Browser-Netzwerktest des Kostenrechners und aller öffentlichen Seiten durchgeführt
- [ ] Tatsächlichen Produktionsbetrieb mit den Texten abgeglichen

## Technische Veröffentlichungssperren

- [ ] Route- und Footer-Tests für Impressum/Datenschutz müssen erfolgreich sein.
- [ ] Entwurfsbanner entfernen erst nach vollständiger Prüfung und Freigabe.
- [ ] `noindex, nofollow` nur nach separater SEO-/Release-Prüfung ändern.
- [ ] Kein Partnerangebot aktivieren, solange Partnerfreigabe, Konditionen, Tracking-URL und Datenschutzinformationen nicht dokumentiert sind.
- [ ] Keine Produktionsmigration, Hosting-Änderung oder Veröffentlichung durch dieses Dokument autorisiert.
- [ ] Nach Änderungen: Tests, Syntaxprüfung und Build erfolgreich; anschließend gesonderte Release-Freigabe einholen.

## Rechtliche Referenzen zur Prüfung

- § 5 DDG: https://www.gesetze-im-internet.de/ddg/__5.html
- DSGVO, insbesondere Art. 5, 6, 12–14, 15–22 und 77: https://eur-lex.europa.eu/eli/reg/2016/679/oj?locale=de
- TDDDG, insbesondere § 25: https://www.gesetze-im-internet.de/tdddg/__25.html
- Thüringer Landesbeauftragter für den Datenschutz und die Informationsfreiheit: https://www.tlfdi.de/

**Release-Entscheidung:** BLOCKIERT, bis alle zutreffenden Pflichtfelder mit realen Daten befüllt, technische Fakten bestätigt und die Entwürfe rechtlich geprüft wurden.
