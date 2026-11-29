# Melifera Suivi Projets

Crée une application web interne en français intitulée « MELIFERA Requêtes ».

OBJECTIF
Permettre aux administrateurs de connaître instantanément l’état exact de chaque requête de financement, achat, prestation, investissement ou projet, de savoir qui doit agir, quelle est la prochaine action et depuis combien de temps le dossier est bloqué.

PRINCIPE PRODUIT
Cette application est la source officielle de suivi. Les formulaires et pièces PDF sont des justificatifs attachés aux requêtes, pas le cœur de l’interface. Le MVP doit être simple, concret, rapide et lisible par une Direction. Ne construis pas une plateforme ERP complexe.

UTILISATEURS
1. Administrateur : voit toutes les requêtes, attribue un responsable, fait avancer ou corrige le statut, consulte l’historique et les alertes.
2. Demandeur / Responsable de BU : crée une requête, joint des pièces, consulte son état et répond aux demandes de complément.
3. Validateur / Service instructeur : donne un avis technique, financier, achats ou juridique selon l’étape.
Pour cette première version, simule les rôles avec un sélecteur de rôle visible dans l’environnement de démonstration. Prépare le code pour une authentification réelle ultérieure.

STATUTS ET PHASES
Phase 1 — Définition et validation du besoin
- Brouillon
- Soumise
- À vérifier
- Compléments demandés
- Recevable
- En étude technique
- En validation budgétaire
- Autorisée
- Rejetée / Ajournée

Phase 2 — Préparation et consultation
- Dossier de consultation en préparation
- Consultation lancée
- Offres reçues

Phase 3 — Évaluation et contractualisation
- Offres en évaluation
- Attribution à approuver
- Attribuée
- Contrat en préparation
- Contrat signé
- Avance en traitement

Phase 4 — Exécution et paiement
- En exécution
- Action corrective demandée
- Étape validée
- Paiement en traitement

Phase 5 — Réception et clôture
- Réception provisoire
- En période de garantie
- Réserves à lever
- Réception définitive
- Clôturée

Chaque statut doit afficher : phase, responsable actuel, date d’entrée dans le statut, prochaine action et échéance.

ÉCRANS DU MVP
1. Connexion de démonstration / choix du rôle.
2. Tableau de bord administrateur :
- cartes : total ouvert, en retard, bloqué, en attente de ma décision, clôturé ce mois ;
- répartition par phase ;
- liste prioritaire des requêtes nécessitant une action ;
- délais moyens par phase ;
- activité récente.
3. Liste des requêtes :
- recherche par numéro, objet, demandeur ou BU ;
- filtres : phase, statut, urgence, BU, responsable, retard, montant ;
- tri par date, ancienneté, montant et urgence ;
- export CSV visible mais simulé si nécessaire.
4. Fiche d’une requête :
- en-tête avec numéro, objet, BU, demandeur, montant TTC, urgence et statut ;
- frise verticale chronologique de toutes les étapes déjà franchies ;
- bloc « À faire maintenant » avec responsable, prochaine action et échéance ;
- onglets : Synthèse, Instruction, Documents, Historique ;
- avis Technique, Finance/Contrôle de gestion, Achats, Juridique ;
- documents avec nom, type, date et auteur ;
- journal d’audit immuable des changements ;
- actions d’administration : demander un complément, affecter, approuver, approuver sous conditions, ajourner, rejeter, passer à l’étape suivante.
5. Création d’une requête en étapes :
- identification ;
- besoin et justification ;
- caractéristiques / spécifications ;
- budget et financement ;
- pièces jointes ;
- récapitulatif avant soumission.
6. Vue « Mes actions » pour chaque validateur.
7. Paramètres simples : Business Units, utilisateurs, rôles, statuts et délais cibles.

DONNÉES D’UNE REQUÊTE
Numéro unique, date de création, demandeur, Business Unit, département bénéficiaire, projet de rattachement, catégorie, urgence, objet, contexte, objectif, résultats attendus, bénéficiaires, spécifications, quantité, lieu, délai souhaité, montant HT, TVA, TTC, devise, budget disponible, ligne budgétaire, source de financement, risques, statut, phase, responsable actuel, prochaine action, échéance, décision, motif et historique.

DONNÉES DE DÉMONSTRATION
Créer 12 requêtes réalistes MELIFERA réparties entre plusieurs BU et phases, avec quelques dossiers en retard, bloqués ou incomplets. Ne pas utiliser de vraies personnes : noms fictifs clairement identifiables comme données de démonstration.

RÈGLES IMPORTANTES
- Une requête ne passe à l’étape suivante qu’après validation explicite.
- Tout changement de statut ajoute une entrée datée au journal d’audit.
- Un rejet, un ajournement ou une demande de complément exige un motif.
- Mettre clairement en évidence les dossiers en retard et ceux sans responsable.
- Les rôles, délais et seuils définitifs portent la mention « à valider par MELIFERA ».
- Ne pas afficher de chiffre financier agrégé trompeur lorsqu’une donnée manque.

DESIGN
Style institutionnel, moderne, élégant, très lisible, non générique.
Palette : bleu profond #203E6C, bleu gris clair #E7EDF5, blanc cassé, anthracite et accent doré discret #C49A4A.
Interface aérée, tableaux lisibles, excellente hiérarchie, badges de statut sobres.
Éviter l’accumulation de petites cartes, les effets 3D, les dégradés excessifs et les animations inutiles.
Desktop prioritaire, mais responsive mobile.
Utiliser Tailwind et shadcn/ui.

TECHNIQUE POUR CE PREMIER BUILD
Créer toutes les pages, routes, composants et interactions du MVP avec des données de démonstration locales.
Préparer une architecture propre pour brancher ensuite une base PostgreSQL/Supabase et une authentification réelle.
Ne publie pas le projet en production.
À la fin, vérifie la navigation, les filtres, les changements de statut simulés et l’affichage responsive.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://melifera-flow.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/51959604-4329-4d8f-8847-9c792b424fdf).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
