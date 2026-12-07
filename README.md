# Domain Checker

Webapplikation zur technischen Überprüfung von Internetdomains. Die Anwendung ist Teil der
Projektarbeit im Modul 133.

## Funktionen

- DNS-Einträge vom Typ A, AAAA, MX, NS und TXT anzeigen
- öffentliche Registrierungsdaten einer Domain abfragen
- IP-Adresse, ungefähren Serverstandort und Netzwerkbetreiber anzeigen
- letzte Abfragen im Browser speichern
- verständliche Meldungen bei fehlenden Daten oder API-Fehlern anzeigen

## Verwendete APIs

- [Google Public DNS](https://developers.google.com/speed/public-dns/docs/doh/json)
- [RDAP.org](https://about.rdap.org/)
- [ipwho.is](https://ipwhois.io/)

## Lokal starten

```bash
npm install
python3 -m http.server 4173
```

Danach ist die Anwendung unter `http://127.0.0.1:4173` erreichbar.

## Validierung

```bash
npm run validate
```

Damit werden HTML, CSS und JavaScript geprüft. Die ausgeführten Prüfungen und manuellen
Testfälle sind in [TESTS.md](TESTS.md) dokumentiert.

## Live-Version

https://codeschlau.github.io/domain-checker/
