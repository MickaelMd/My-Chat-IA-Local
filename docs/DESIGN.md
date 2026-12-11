# DESIGN.md — style de l'interface

Ambiance : outil de développeur, sombre, net, précis. Inspirations : la disposition des messages de
Character.AI et l'esthétique du site de Sui (labels en mono terminés par « / », arborescences `└──`,
petits boutons carrés, accent bleu électrique). Thème sombre uniquement.

## Couleurs (variables CSS dans `client/src/index.css`, exposées à Tailwind)
```
--bg:        #07080a   fond de page
--panel:     #101216   barre latérale, en-têtes, menus
--bubble:    #1a1c21   bulles de message
--raised:    #24272e   boutons carrés, survol
--border:    #2a2d34
--text:      #e8eaed
--muted:     #8b909a   textes secondaires, labels mono
--accent:    #4c8dff   bleu : bouton principal, focus, branche active
--accent-hi: #6aa1ff
--danger:    #ff5c5c
```
Aucun dégradé, aucune lueur, aucune ombre portée lourde. Bordures de 1 px en `--border`.

## Typographie
- Texte : Inter, 15 px, interlignage 1.6.
- Mono (JetBrains Mono, 12–13 px, couleur `--muted`) pour tout ce qui est « méta » :
  labels de section (`conversations/`, `réflexion/`), compteurs de branches, langage des blocs de code,
  horodatages, raccourcis clavier.

## Composants
- **Boutons icônes** : carrés 28 × 28, fond `--raised`, rayon 3 px, icône lucide 16 px.
  Survol : icône en `--accent`. Comme les « + » du menu de Sui.
- **Bouton principal** (connexion, etc.) : fond `--accent`, texte blanc, rayon 3 px, pas d'arrondi pilule.
- **Barre latérale** : fond `--panel`, 280 px. Label mono `conversations/` puis la liste façon
  arborescence : chaque titre précédé de `└──` en mono `--muted` ; conversation active en `--text`,
  les autres en `--muted`. En haut : bouton « nouvelle conversation ». En bas : nom d'utilisateur + déconnexion.
- **Messages** (façon Character.AI) : colonne centrée, largeur max 760 px.
  Bulle assistant à gauche, fond `--bubble`, rayon 16 px, padding 14 × 18.
  Bulle utilisateur à droite, même style avec une bordure gauche de 2 px en `--accent`.
  Sous chaque bulle, une ligne discrète (visible au survol, toujours visible sur mobile) :
  `‹ 2/30 ›` en mono `--muted` (seulement s'il y a plusieurs branches), puis icônes
  copier, éditer (user), régénérer (assistant), supprimer.
- **Réflexion du modèle** : bloc repliable au-dessus de la réponse, titre mono `réflexion/`, replié par défaut.
- **Blocs de code** : fond `#0c0d10`, bordure `--border`, en-tête avec le langage en mono
  (`typescript/`) et un bouton carré copier.
- **Barre de saisie** : en bas, pilule arrondie (rayon 24 px), fond `--panel`, bordure `--border`,
  placeholder « Message… ». À droite : bouton rond **blanc** avec flèche noire pour envoyer
  (devient un carré « stop » pendant la génération). À côté, bouton rond bordé pour joindre une image.
  Aperçus des images jointes en vignettes 56 px au-dessus du champ, avec une croix pour retirer.
  Entrée = envoyer, Maj+Entrée = nouvelle ligne. Le champ grandit jusqu'à 8 lignes.
- **Page de connexion** : fond `--bg`, carte centrée `--panel` 360 px, titre en mono `chat-local/`,
  sous-titre `└── connexion` ou `└── inscription`.

## Comportement
- Défilement automatique vers le bas pendant le streaming, sauf si l'utilisateur est remonté.
- Responsive : sous 768 px, la barre latérale devient un tiroir ouvert par un bouton carré.
- Focus clavier visible : contour 1 px `--accent`.
