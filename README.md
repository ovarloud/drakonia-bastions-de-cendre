# Drakonia : Les Bastions de Cendre (V2)

Jeu de stratégie tactique et de gestion de château **au tour par tour Dark Fantasy**, inspiré de *Heroes of Might and Magic III* et de l'univers *Donjons & Dragons*, développé en **Application Web Progressive (PWA)** 100 % autonome (hors ligne) pour **PC**, **Android**, **iPhone** et **iPad**.

- **Jouer directement (GitHub Pages) :** https://ovarloud.github.io/drakonia-bastions-de-cendre/
- **Dépôt GitHub :** https://github.com/ovarloud/drakonia-bastions-de-cendre

> **Note visuelle (V2) :** L'écran titre, les 4 grandes scènes panoramiques (dont le grand intérieur de la Citadelle Draconique), les 4 héros draconiques, le *Lancier Kobold*, le *Dragon Pourpre Ancien* (recadré depuis la bannière IA) et les 4 icônes PWA utilisent de **véritables peintures Dark Fantasy générées par IA**. Les autres portraits de créatures, reliques et 3 intérieurs de factions supplémentaires utilisent actuellement des **variantes picturales harmonisées** (zéro silhouette géométrique brute, zéro 404) en attendant la réinitialisation du quota de génération d'images (~5 jours) ou l'ajout d'une clé API externe.

---

## Nouveautés V2

- **4 Factions jouables** (avec bâtiments thématiques, héros de départ, intérieur de citadelle dédié et 6 paliers de créatures chacun — **26 unités** au total dans le Codex) :
  - **Ordre Draconique** (*Aldric de Cendreval*)
  - **Légion d'Obsidienne** (*Varek, Gardien d'Obsidienne*)
  - **Clans Gobelinoïdes** (*Grishnak, Chef de Guerre*)
  - **Légion Infernale** (*Azrath, Seigneur du Gouffre*)
- **6 Chapitres de campagne** répartis en 2 arcs :
  - **Campagne Draconique (Chapitres I–III)** : *La Vallée des Braises*, *Les Marches d'Obsidienne*, *La Couronne du Volcan* (conservation du héros principal, des artefacts et des 3 Héros Légendaires débloqués).
  - **Chroniques des Factions (Chapitres IV–VI, accessibles immédiatement)** : *Le Serment d'Obsidienne*, *La Marée du Ravin Rouge*, *Les Portes de l'Abîme*.
  - Possibilité de **choisir ou remplacer sa faction** sur chaque chapitre depuis l'écran *Chapitres*.
- **Intérieurs de Citadelle monumentaux façon HoMM III** :
  - Grande scène panoramique avec profondeur, effet de parallaxe, braises ambiantes et palette propre à chaque faction.
  - **Bâtiments construits affichés directement sur le panorama** avec portraits des créatures et stock disponible (`×N`), couronnes de niveau (`I/II/III`), bonus d'or quotidien, mode **`Plans`** pour prévisualiser les édifices non bâtis, animation lumineuse à la construction et **infobulles détaillées**.
- **Carte d'aventure structurée & Minimap** :
  - Routes pavées d'obsidienne auto-connectées, reliefs volcaniques enrichis, rivages de lave animés et brouillard de guerre adouci.
  - **Citadelles miniatures majestueuses** par faction évoluant visuellement avec le niveau des remparts (`0–3`).
  - **Trésors et lieux stylisés** : coffres débordants d'or scintillant, piédestaux de reliques avec rayon lumineux, mines à bannière de faction, portails de boss, prisons montrant le portrait du Héros Légendaire, gardes et héros ennemis illustrés.
  - **Minimap interactive** (persistante en bas à droite sur PC, activable sur mobile) et **affichage de l'Or agrandi** avec revenu journalier mis en valeur.
- **Arène de combat tactique en 3D (Three.js)** :
  - **26 figurines 3D articulées** distinctes (dragons à mâchoire et ailes mobiles, géants et démons colossaux **jusqu'à `1,88×` la taille de l'infanterie** avec socle runique doré et aura vivante, chevaliers, cavaliers warg, archers/arbalétriers, prêtresses/chamans et infanterie).
  - **Animations et gestes dédiés** : marche/galop/vol le long du chemin hexagonal, frappe de mêlée avec fente, tir à l'arc/arbalète/fronde avec recul, souffle draconique ouvrant la mâchoire, incantation magique, posture de défense, recul d'impact et chute à la mort.
  - **Décors et reliefs réalistes** : textures procédurales PBR (basalte, roche fissurée, maçonnerie d'obsidienne, magma animé), plateau surélevé avec falaises et fosse de lave, amas rocheux multi-facettes projetant des ombres douces, fortifications de siège 3D (remparts, porte destructible, tours enflammées), effets de sorts/projectiles 3D et bascule **Vue 3D / Vue Haute** (avec repli SVG automatique si WebGL est indisponible).
  - **Portée de déplacement ennemie** affichée en rouge/magenta au survol (ou via le bouton **`Portée`** sur mobile).
  - **Infobulles complètes au survol** sur les héros ennemis, citadelles, trésors/lieux et créatures en combat (caractéristiques, capacités spéciales expliquées en français, menace relative, estimation dégâts/pertes/riposte).
  - **Rejeu manuel après Combat Automatique** : bouton **`Rejouer le combat (manuel)`** sur l'écran de résultat (Victoire ou Défaite) restaurant les armées et le mana initiaux en phase de déploiement.

---

## Installer sur mobile, tablette & PC

### iPhone & iPad (Safari)
1. Ouvrez **https://ovarloud.github.io/drakonia-bastions-de-cendre/** dans **Safari**.
2. Touchez le bouton **Partager**, puis **« Sur l'écran d'accueil »** → **« Ajouter »**.

### Android (Chrome / Edge)
1. Ouvrez le lien dans **Chrome** ou **Edge**.
2. Touchez **Installer** sur l'écran titre (ou le menu `⋮` → **« Installer l'application »**).
3. Lancez **Drakonia** en plein écran depuis votre écran d'accueil, même hors ligne.

### PC (Chrome / Edge)
1. Ouvrez le lien puis cliquez sur l'icône d'installation dans la barre d'adresse.

---

## Commandes locales

```bash
npm install
npm run dev          # Serveur de développement Vite
npm run typecheck    # Vérification TypeScript (tsc --noEmit)
npm test             # Tests unitaires Vitest (23 tests : 6 chapitres, 4 factions, rejeu, portée ennemie)
npm run build        # Compilation de production dans dist/
npm run preview      # Prévisualisation du build dist/
```

---

## Architecture

```
src/
├── audio/        # Synthétiseur musical & SFX Web Audio API
├── components/   # Écrans responsives PC/mobile (Citadelle HoMM, Carte, Combat, Codex, Fiches) & VFX Canvas 2D
├── data/         # Contenu data-driven (4 factions jouables, 26 unités, 11 héros, 22 artefacts, 6 chapitres)
├── engine/       # Grille hex, pathfinding A*, combat, château multi-faction, IA, sauvegarde
├── store/        # État global Zustand + snapshot de rejeu manuel
└── types/        # Contrats TypeScript partagés
```
