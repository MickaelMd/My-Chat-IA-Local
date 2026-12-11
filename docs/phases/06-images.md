# Phase 06 — Envoi d'images

## Prérequis (à vérifier par l'humain avant de commencer)
Le serveur llama.cpp doit être lancé avec le fichier de projection vision du modèle (`--mmproj`),
sinon le modèle ne peut pas lire les images.

## À faire
- `POST /api/uploads` (multipart, png/jpeg/webp, 10 Mo max, nom de fichier aléatoire dans `DATA_DIR/uploads`).
- `GET /api/uploads/:id` réservé au propriétaire.
- Rattachement des images au message (`attachments.message_id`) à l'envoi.
- Envoi au modèle au format `image_url` en data URL (voir AGENTS.md), y compris pour les images
  des messages précédents du chemin.
- Client : bouton image + glisser-déposer + coller depuis le presse-papiers, vignettes avant envoi,
  images affichées dans les bulles, clic = aperçu en grand.
- Éditer un message avec images conserve ses images (avec possibilité d'en retirer).
- Supprimer une conversation ou un message supprime aussi les fichiers sur disque.

## Critères d'acceptation
- J'envoie une capture d'écran et le modèle la décrit correctement.
- Un fichier trop gros ou d'un autre type est refusé avec un message clair.
- Un autre utilisateur ne peut pas ouvrir l'URL de mes images.
