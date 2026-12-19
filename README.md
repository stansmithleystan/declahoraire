# Mes heures d'intérim

Application de suivi des heures pour intérimaires : saisie quotidienne (début, fin, pause, mission), total hebdomadaire, heures supplémentaires (25 % de la 36e à la 43e heure, 50 % au-delà), estimation du brut avec IFM (10 %) et indemnité de congés payés (10 %), résumé mensuel et relevé à envoyer à l'agence.

En ligne : https://stansmithleystan.github.io/declahoraire/

Deux versions partagent la même logique de calcul (`shared/core.ts`) :

| Dossier   | Techno                                        | Cible                                    |
|-----------|-----------------------------------------------|------------------------------------------|
| `web/`    | React 19 + Vite (TypeScript)                  | Navigateur, mobile-first, adapté ordinateur |
| `mobile/` | React Native 0.89 **sans Expo** (CLI)         | iOS / Android                            |
| `shared/` | TypeScript pur, sans dépendance               | Calculs, dates, export CSV/relevé        |

## Version web

```bash
cd web
npm install
npm run dev      # développement
npm run build    # production → web/dist
```

Mise en page : barre d'onglets en bas sur téléphone, navigation latérale et deux colonnes à partir de 1000 px. Les données restent dans le navigateur (localStorage) ; une sauvegarde JSON peut être copiée et restaurée depuis *Réglages*.

## Version mobile (React Native CLI)

```bash
cd mobile
npm install
cd ios && pod install && cd ..
npm run ios       # simulateur iOS
npm run android   # Android
```

Les données sont stockées avec `@react-native-async-storage/async-storage`. Metro surveille `../shared` (voir `mobile/metro.config.js`).

### Compiler un .ipa non signé

```bash
./scripts/build-ipa.sh
```

Produit `mobile/ios/build/MesHeures-unsigned.ipa`. Ce fichier n'est pas signé : il faut le signer (AltStore, Sideloadly, `codesign`…) avant de l'installer sur un iPhone.

## Calculs

- Durée = fin − début − pause ; si la fin est avant le début, la fin est le lendemain (poste de nuit).
- Heures sup. calculées par semaine civile (lundi → dimanche) au-delà du seuil réglable (35 h par défaut).
- Brut estimé = heures × taux + majorations, + IFM, + congés payés calculés sur (brut + IFM). C'est une estimation : seule la fiche de paie fait foi.
