# Testprotokoll

Stand: 07.12.2026

## Automatische Prüfungen

| Prüfung | Befehl | Ergebnis |
| --- | --- | --- |
| HTML | `npm run validate:html` | bestanden |
| CSS | `npm run validate:css` | bestanden |
| JavaScript | `npm run validate:js` | bestanden |
| Abhängigkeiten | `npm audit` | 0 Sicherheitslücken |

## Browser-Tests

| Testfall | Erwartetes Verhalten | Ergebnis |
| --- | --- | --- |
| Gültige Domain | DNS-, RDAP- und IP-Daten werden angezeigt | bestanden |
| Ungültige Eingabe | Eine verständliche Fehlermeldung erscheint | bestanden |
| Nicht vorhandene Domain | Es erscheint eine Meldung zu fehlenden DNS-Daten | bestanden |
| Einzelne API nicht erreichbar | Vorhandene Daten bleiben sichtbar und eine Warnung erscheint | bestanden |
| Seite neu laden | Die letzte Domain und ihre Resultate werden wiederhergestellt | bestanden |
| Mobile Ansicht (375 × 812 px) | Formular, Meldungen und Resultate bleiben benutzbar | bestanden |

Die drei APIs wurden gemeinsam mit `simulix.com` getestet. Beim zusätzlichen lokalen Test war
`ipwho.is` zeitweise wegen des Anfragelimits nicht erreichbar. Dabei wurde die vorgesehene
Warnmeldung korrekt angezeigt, während die DNS- und RDAP-Daten sichtbar blieben.
