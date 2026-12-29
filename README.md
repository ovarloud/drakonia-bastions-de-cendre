# Drakonia : Les Bastions de Cendre

Jeu de stratégie tactique et de gestion de château **au tour par tour Dark Fantasy**, inspiré de *Heroes of Might and Magic III* et de l'univers *Donjons & Dragons*, développé en **Application Web Progressive (PWA)** 100 % autonome (hors ligne) pour **PC**, **Android**, **iPhone** et **iPad**.

- **Jouer directement (GitHub Pages) :** https://ovarloud.github.io/drakonia-bastions-de-cendre/
- **Dépôt GitHub :** https://github.com/ovarloud/drakonia-bastions-de-cendre

> **Note visuelle (V1) :** Les 20 illustrations actuellement intégrées dans `public/art/` sont des visuels procéduraux temporaires générés pour assurer une V1 100 % jouable sans image cassée en attendant la passe d'illustrations Dark Fantasy peintes par IA (mise à jour prévue prochainement).

---

## Installer sur mobile, tablette & PC

### iPhone & iPad (Safari)
1. Ouvrez **https://ovarloud.github.io/drakonia-bastions-de-cendre/** dans **Safari**.
2. Touchez le bouton **Partager** (carré avec flèche vers le haut).
3. Choisissez **« Sur l'écran d'accueil »**, puis confirmez **« Ajouter »**.

### Android (Chrome / Edge)
1. Ouvrez le lien dans **Chrome** ou **Edge**.
2. Touchez le bouton **Installer** sur l'écran titre (ou le menu `⋮` → **« Installer l'application »** / **« Ajouter à l'écran d'accueil »**).
3. Lancez **Drakonia** en plein écran depuis votre écran d'accueil, même hors ligne.

### PC (Chrome / Edge)
1. Ouvrez le lien puis cliquez sur l'icône d'installation dans la barre d'adresse pour ajouter l'application sur votre bureau.

---

## Fonctionnalités de la V1

### Faction jouable : la Citadelle Draconique
Architecture strictement *data-driven* prête à accueillir de nouvelles factions en V2.
- **6 paliers d'unités équilibrées** : *Kobolds Lanciers* (T1), *Archers Écailles-de-Braise* (T2), *Drakes Cendrés* (T3, vol court), *Chevaliers Draconides* (T4, perce-armure & double riposte), *Prêtresses de la Flamme* (T5, tir & soin), *Dragon Ancien Pourpre* (T6, vol libre, souffle sur 2 hexagones & immunité feu).
- **16 bâtiments de château** (1 construction par tour) : économie (*Salle du Conseil* → *Capitole*), fortifications de siège (*Remparts d'Obsidienne* → *Citadelle* → *Donjon Draconique* ajoutant murs, porte destructible et tours de tir), *Guilde des Mages* (niveaux 1 à 3), *Taverne des Flammes*, *Forge Runique* et 6 demeures de créatures.
- **8 sorts tactiques** (*Trait de Feu*, *Armure d'Écailles*, *Hâte*, *Souffle de Cendre*, *Entrave de Glace*, *Résurrection Mineure*, *Fureur Draconique*, *Pluie de Météores*).

### Campagne en 3 chapitres progressifs
Avec conservation du héros principal (niveau, stats, sorts, talents, artefact équipés & inventaire) et des Héros Légendaires débloqués :
1. **Chapitre I — La Vallée des Braises** (*Accessible*) : sécuriser le bastion, les mines et libérer un premier Héros Légendaire.
2. **Chapitre II — Les Marches d'Obsidienne** (*Intermédiaire*) : affronter un seigneur rival actif et réunir les 3 stèles runiques cachées.
3. **Chapitre III — La Couronne du Volcan** (*Épique*) : défendre votre citadelle, éveiller le Gardien du Volcan et assiéger le trône de Malvorn.

### Artefacts magiques D&D & 3 Héros Légendaires
- **22 artefacts uniques** sur 6 emplacements (*Arme*, *Armure*, *Heaume*, *Anneau*, *Amulette*, *Relique*) et 4 raretés (*Commun*, *Rare*, *Épique*, *Légendaire*).
- **2 panoplies complètes (bonus 2 et 3 pièces)** : *Panoplie du Premier Wyrm* et *Égide du Gardien d'Obsidienne*.
- **3 Héros Légendaires rares** à débloquer via quêtes secrètes (en plus du héros de départ *Aldric de Cendreval*) :
  - *Kaelen l'Invaincu* — retenu dans une forteresse-prison lourdement gardée.
  - *Vaelora, Sœur des Braises* — éveillée par un rituel de 3 stèles runiques cachées.
  - *Ignis-Rex, le Chevalier Wyrm* — protégé par la quête du Sanctuaire Volcanique.

### Combat tactique hexagonal (11×7) & Sièges
- Phase de déploiement stratégique avant le tour 1.
- Barre d'initiative, obstacles, remparts, porte destructible et tours de tir automatiques lors des sièges.
- Formule de dégâts style HoMM III, riposte (1 par tour sauf capacités/artefacts spéciaux), tir à distance avec pénalité en mêlée, souffle de dragon sur 2 hexagones, *Attendre*, *Défendre*, grimoire de sorts et *Auto-Combat*.
- Effets visuels Canvas 2D (braises, arcs de projectiles, souffles, météores, nombres de dégâts) et **musiques/bruitages procéduraux Web Audio API**.

---

## Contrôles

- **Carte d'aventure :**
  - *PC* : cliquer-glisser pour déplacer la caméra, molette ou `+ / −` pour zoomer, 1er clic sur une case pour prévisualiser le chemin A*, 2e clic (ou double-clic / bouton *Déplacer*) pour marcher.
  - *Mobile / Tablette* : glisser pour naviguer, 1er tap pour prévisualiser le trajet, 2e tap (ou bouton *Déplacer*) pour avancer.
- **Combat hexagonal :**
  - *PC* : survol pour prévisualiser dégâts, pertes et riposte ; clic pour déplacer, attaquer ou lancer un sort.
  - *Mobile / Tablette* : 1er tap pour prévisualiser l'action ; 2e tap (ou bouton *Confirmer*) pour exécuter.
- **Sauvegardes :** sauvegarde automatique locale, 3 emplacements manuels et export/import JSON.

---

## Commandes locales

```bash
npm install
npm run dev          # Serveur de développement Vite
npm run typecheck    # Vérification TypeScript (tsc --noEmit)
npm test             # Tests unitaires Vitest (dont connectivité des 3 cartes)
npm run build        # Compilation de production dans dist/
npm run preview      # Prévisualisation du build dist/
```

---

## Architecture & pistes V2

```
src/
├── audio/        # Synthétiseur musical & SFX Web Audio API
├── components/   # Écrans responsives PC/mobile & effets Canvas 2D
├── data/         # Contenu data-driven (factions, héros, artefacts, campagnes)
├── engine/       # Grille hex, pathfinding A*, combat, château, IA, sauvegarde
├── store/        # État global Zustand
└── types/        # Contrats TypeScript partagés
```

Pistes prêtes pour la V2 :
- Remplacement des 20 visuels temporaires par la galerie d'illustrations Dark Fantasy IA.
- Ajout de nouvelles factions jouables (Nécropole d'Obsidienne, Clans Gobelinoïdes, Légion Infernale).
- Éditeur de cartes et chapitres supplémentaires.
- Synchronisation cloud optionnelle des sauvegardes entre PC et mobile.
