# Arx Citharoedi : Salus Rockstarii

Dixième jeu de la [salle de jeux](https://salle-de-jeux-louis.vercel.app). Simili de *Rogue Star Rescue* : une défense d'arène en vue de haut 3D, au tir, aux cartes et à la stratégie. La Legio Harmonica protège les deux Foci Harmonici (réacteurs) contre la Massa Informis, élève des tourelles, des remparts et des pylônes sur les dalles blanches, et abat les boss de quatre arènes, puis la Massa Informis dans son Sanctum, pour libérer le Citharoedus Magnus. Un ou deux héros, clavier, manette ou écran tactile.

En ligne : <https://arx-citharoedi-salus-rockstarii.vercel.app>

*Rogue Star Rescue* n'est ici qu'une inspiration de genre : aucun nom, aucun personnage, aucune image ni aucun son n'en est repris. Le prototype d'origine (un fichier HTML tactique au tour par tour) a servi de base de règles ; tout le reste (vue 3D, temps réel, décors, personnages, effets, musique) est dessiné et synthétisé par le code.

## Ce que contient le jeu

- **Quatre héros** : Guillaumus (Praefectus Ballistae : une tourelle à prix réduit toutes les 10 secondes), Emilius (Explorator Ignis : critiques et jetpack gratuit), Luigus (Architectus Chordae : Organe Complet étendu aux diagonales) et Super Marius (Vindex Gravitatis : robuste, ses tirs repoussent les ennemis). Niveau 20 au plus, sept attributs (Vitalitas, Vis Bellica, Lorica, Ingenium, Celeritas, Harmonia, Fortuna).
- **Campagne (mode principal, stratégie et action)** : avant la première vague, puis toutes les deux vagues (réglable), le temps s'arrête : boutique (armes, murs, sentinelles, pylônes, canons, gelées de mana alliées, réparation des réacteurs), puis une minute (réglable) pour poser ses défenses au curseur. Chaque héros dispose d'un lot (4 murs, 4 sentinelles, 3 pylônes, 2 gelées) qui se reconstitue à chaque préparation ; en vague, C pose le reste devant soi. Les vagues se jouent en temps réel.
- **Modes bonus** (menu « Modes bonus ») : Action, Stratégie, Assaut sans fin.
- **Réglages** : visée automatique ou manuelle (stick droit, souris), tir ami (désactivé par défaut), durée de la préparation, fréquence de la boutique, écrans d'ouverture (signatures FloMilio et Waitoz, passables).
- **Mode Action** : tout en temps réel. Le héros court, vise automatiquement l'ennemi le plus proche, esquive, et joue des cartes à la volée (main de quatre, Vis qui se régénère).
- **Mode Stratégie** : le temps s'arrête pendant la phase d'Ordo (curseur par joueur, cartes, TIR pour être prêt), puis neuf secondes d'assaut. Les attaques du boss sont annoncées (Augure).
- **Assaut sans fin** : vagues de plus en plus dures, score gardé.
- **Cinq arènes** (Forges de Vulcanus, Basilique de l'Écho, Cloaque Technocratique, Scène de l'Arx Maxima, puis le Sanctum de la Massa Informis, boss final), cinq vagues chacune puis un boss à trois phases (Leviathan Ruber, Kassandrum Cacophonia, Crux Joachimus et Hillardum, Archi-Massa Imperator), avec zones annoncées, marques de Dissonantia et brouillage des coûts.
- **Cartes** : TURRIS (tourelles, remparts, pylônes), MILES (soldats), STRATAGEMA, HEROICA. Rejouer une tourelle la fait monter de rang ; la forge au Castrum la renforce.
- **Corpus Organicum** : une tourelle d'artillerie entourée d'un rempart (FRONT) et d'un pylône (SUPPORT) forme un Organe Complet (+30 % de dégâts, du Furor). Isolée, elle s'atrophie.
- **Furor et RAMPAGE** : la jauge se remplit en combattant ; à pleine charge, cadence doublée (et, dans l'Arx Maxima, sbires étourdis).
- **Castrum** : points d'attributs, arsenal (armes, armures, modules, accessoires), deck de vingt cartes, réserve de trois objets (dont la Plume de phénix).

## Commandes

| Action | Joueur 1 | Joueur 2 | Manette |
|---|---|---|---|
| Déplacement | ZQSD ou WASD (flèches en solo) | Flèches | Stick gauche ou croix |
| Tir (visée automatique) | E, G ou Espace | K, Ctrl droit ou Entrée | X ou gâchette droite (stick droit : viser) |
| Jouer la carte | C | J ou pavé 1 | A |
| Carte suivante, précédente | V, B | I ou pavé 2 | RB, LB |
| Esquive | Maj gauche ou R | L ou pavé 0 | B |
| Furor | X | U ou pavé 3 | Y |
| Objets | 1, 2, 3 | | Gâchette gauche |
| Pause | Échap | Échap | Start |

Sur téléphone ou tablette, une croix glissante et cinq boutons (TIR, CARTE, SUIV., ESQ., FUROR) apparaissent à l'écran, et un toucher sur une carte ou un objet les choisit. Le menu Pause est commun à tous les jeux de la salle.

## Organisation du code

```
index.html, css/style.css       page et styles (CSS simple, sans bibliothèque)
js/socle.js, js/tactile.js      menu Pause commun et commandes tactiles (communs à la salle)
js/donnees.js                   héros, cartes, équipements, ennemis, boss, arènes, récit
js/sauvegarde.js                sauvegarde locale (clé arx_citharoedi_save_v1)
js/audio.js                     musique et effets synthétisés (Web Audio)
js/entrees.js                   clavier et manettes, un joueur par jeu d'entrées
js/moteur.js                    état de la partie, grille, héros, cartes, Corpus Organicum
js/ennemis.js                   ennemis, boss, tourelles, vagues, phases du mode Stratégie
js/bastion.js                   mode Campagne : lots, préparation, boutique, gelées, visée manuelle
js/rendu.js                     projection en perspective, décors, personnages, interface de jeu
js/interface.js                 menus, Castrum, récit, bilans
js/jeu.js                       boucle fixe à 60 Hz, réglages, tactile
js/extras.js, sw.js             version, service worker
outils/                         contrôles (syntaxe, robot joueur, manette et tactile, captures, en ligne)
```

## Lancer et contrôler

Site statique : ouvrir `index.html` par un petit serveur (`python3 -m http.server`) suffit.

```
bash outils/syntaxe.sh                      contrôle de syntaxe
node outils/bot.mjs 0 action 1              robot joueur (arène 0 à 3, action | strategy | endless, 1 ou 2 joueurs)
node outils/controle.mjs                    manette, deux joueurs au clavier, tactile, coût d'une image
node outils/captures.mjs /tmp/photos        images pour le portail
node outils/en_ligne.mjs                    contrôle de la version publiée
```

Les contrôles utilisent un Chromium invisible et muet.

## Licence

MIT (voir `LICENSE`).
