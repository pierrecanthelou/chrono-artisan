# Spécifications — Application de suivi des séances de création

**Cible :** artisane créant des objets en tissu (type animaux) et des mobiles bois + tissu
**Objectif métier :** savoir si la réalisation d'un objet est rentable par rapport au SMIC, et suivre le temps de travail sous toutes ses formes (fabrication, interruptions, marché, boutique, vacances)

---

## 1. Règles métier

### 1.1 Séance de création

| Champ | Description |
|---|---|
| id | Identifiant |
| Référence | Une seule référence par séance (ex. "vache", ou "mobile" — un mobile composé de plusieurs animaux en tissu compte comme une seule référence) |
| Quantité | Nombre d'unités de cette référence réalisées dans la séance |
| Prix unitaire | Prix de vente d'une unité de cette référence |
| Vendeur | Un seul vendeur par séance, choisi dans une liste paramétrable (ex. *Moi*, *Cluny*) |
| Statut | nouveau / démarré / pause / terminé / archivé |

**Prix total de la séance** = Prix unitaire × Quantité.

La création propose une auto-complétion sur le champ Référence, à partir des références déjà utilisées.

Une séance n'a pas de date propre : sa répartition dans le temps est portée par les journées de travail (1.2).

### 1.2 Journées de travail

Une séance peut se dérouler sur plusieurs jours. Chaque jour où du temps de fabrication est effectué sur une séance donne lieu à une entrée :

| Champ | Description |
|---|---|
| id | Identifiant |
| Séance | Séance concernée |
| Date | Jour travaillé |
| Durée | Temps de fabrication cumulé ce jour-là, pour cette séance |

Quand le chronomètre d'une séance est mis en pause ou arrêté, la durée de l'intervalle actif écoulé est ajoutée à l'entrée du jour en cours pour cette séance (créée si elle n'existe pas encore). Une séance peut ainsi accumuler plusieurs journées de travail, chacune avec sa propre durée.

**Temps de fabrication d'une séance** = somme des durées de ses journées de travail.

Le temps de fabrication peut aussi être ajusté manuellement (ajout ou retrait) sur une journée donnée, en plus du chronomètre, par pas de 5 minutes.

### 1.3 Machine à états du temps ("boutons de temps")

| État actuel | Action | Nouvel état |
|---|---|---|
| Nouveau | Démarrer | Démarré |
| Démarré | Pause | Pause |
| Démarré | Terminer | Terminé |
| Pause | Reprendre | Démarré |
| Pause | Terminer | Terminé |
| Terminé | Archiver | Archivé |
| Terminé | Reprendre | Démarré |

> **Amendement ADD-01 (retour utilisatrice, 2026-08-13)** — la ligne « Terminé | Reprendre | Démarré » complète le tableau : reprendre une séance déjà déclarée terminée est un geste du produit (CA-LST-8, doc de critères), et cette reprise conserve la quantité et le prix unitaire déjà enregistrés (CA-LST-9).

Un seul chronomètre est actif à la fois, tous types confondus (séance, "Autre" — voir 1.4). Démarrer ou reprendre l'un met automatiquement en pause celui qui était actif.

### 1.4 Temps non-productifs

| Type | Mesure | Rattachement |
|---|---|---|
| Autre *(interruption, comptabilité, publicité...)* | Chronomètre à la minute (démarrer/arrêter), horodatage début et fin | Peut être lancé depuis l'écran d'une séance (met celle-ci en pause) ou de façon autonome ; compte dans les statistiques de la période dans tous les cas |
| Marché / Boutique | Type (marché ou boutique), date, plage horaire (heure de début et de fin, défaut 9h–19h) | Entité indépendante, non rattachée à une séance |
| Vacances | Date de début, date de fin | Entité indépendante ; n'est pas du temps de travail, sert uniquement à ce que les graphiques (1.5) ne montrent pas de vide pendant les périodes d'inactivité |

Le temps de travail total d'une période regroupe : fabrication + Autre + marché + boutique. Les vacances en sont exclues.

### 1.5 Calculs et rapports

**À la fin d'une séance :**
- Temps de fabrication = somme des durées des journées de travail de la séance
- Rentabilité de l'objet = Prix unitaire ÷ (Temps de fabrication ÷ Quantité) — présentée comme "ce que rapporte 1 objet par heure"
- Pourcentage vs SMIC = Rentabilité de l'objet ÷ SMIC horaire de référence (paramètre) × 100
- Valeur par défaut du SMIC horaire de référence : 9,4 €/h (modifiable, § 3 « Paramètres utilisatrice »)
- Couleur : vert si Rentabilité ≥ SMIC de référence, rouge sinon
- Le temps de fabrication et le temps "Autre" rattaché à la séance sont affichés en complément, en retrait visuel par rapport à la rentabilité

**Moyennes par référence :**
- Pour chaque référence, temps de fabrication moyen par unité = moyenne de (temps de fabrication ÷ quantité) sur toutes les séances terminées de cette référence

**Rapports périodiques (semaine / mois / année) :**
- Heures de travail par catégorie (fabrication, Autre, marché, boutique) sur la période
- Les séances archivées restent incluses dans ces totaux

**Graphiques :**
- Barres cumulées, une barre par unité de temps : jour (sur 3 derniers mois), semaine (sur 6 derniers mois), mois (sur 12 derniers mois)
- Chaque barre empile 5 catégories colorées : travail manuel, Autre, marché, boutique, vacances

### 1.6 Consultations

| Vue | Contenu |
|---|---|
| Séances en cours | `référence (quantité)`, triées par date croissante |
| Détail séance en cours | Chronomètre, boutons contextuels, bouton "Autre" |
| Détail séance terminée | Rentabilité (mise en avant, couleur + %) ; temps de fabrication et temps "Autre" (en retrait) |
| Séances terminées (liste) | `référence`, `prix total`, indicateur de rentabilité — n'affiche pas les séances archivées |
| Moyennes par référence | Référence → temps de fabrication moyen par unité |
| Marché / Boutique | Liste des créneaux |
| Vacances | Liste des périodes |
| Rapport périodique | Heures par catégorie, sélecteur semaine/mois/année |
| Graphique | Barres empilées par catégorie, sélecteur 3 mois/semestre/année |

### 1.7 Actions et confirmations

Toute action destructrice ou définitive (supprimer, terminer, archiver, modifier une séance ou un créneau) ouvre un dialogue de confirmation avant exécution. La modification d'une séance est possible à tout moment, quel que soit son statut.

---

## 2. Écrans & interactions

1. **Accueil** : affiche le chronomètre actif s'il y en a un ; sinon la liste des séances en cours ; sinon un bouton pour créer une séance
2. **Nouvelle séance** : référence (autocomplétion), quantité, prix unitaire, vendeur
3. **Détail séance / Timer** : boutons contextuels selon l'état, bouton "Autre", ajustement manuel du temps de fabrication sur la journée en cours
4. **Détail séance terminée** : bandeau de rentabilité (grand format, couleur, pourcentage), temps de fabrication et temps "Autre" en dessous, plus petits
5. **Liste séances en cours**
6. **Liste séances terminées**
7. **Marché / Boutique** : liste des créneaux, formulaire d'ajout (type, date, plage horaire)
8. **Vacances** : liste des périodes, formulaire d'ajout (date début, date fin)
9. **Moyennes par référence** : liste référence → temps moyen
10. **Rapports** : sélecteur de période, heures par catégorie
11. **Graphiques** : sélecteur de période, barres empilées 5 couleurs
12. **Paramètres** : code de synchronisation Cloudflare, liste des vendeurs, valeur du SMIC horaire de référence

Chaque action destructrice ou définitive (1.7) utilise le même pattern de confirmation sur tous les écrans concernés.

---

## 3. Modèle de données

```
Séance
├── id
├── statut : nouveau | démarré | pause | terminé | archivé
├── référence
├── quantité
├── prix_unitaire
└── vendeur

JournéeTravail
├── id
├── séance_id
├── date
└── durée

Autre (interruption / comptabilité / publicité...)
├── id
├── horodatage_debut
├── horodatage_fin
└── séance_liée (optionnel)

CréneauVente (marché / boutique)
├── id
├── type : marché | boutique
├── lieu
├── date
├── heure_debut
└── heure_fin

Vacances
├── id
├── date_debut
├── date_fin
└── motif (optionnel)

Paramètres utilisatrice
├── code_synchro_cloudflare
├── liste_vendeurs
└── smic_horaire_reference
```

**Vacances** : la période court de `date_debut` à `date_fin`, **bornes comprises** — du 10 au 24 août 2026 fait 15 jours. Une période dont la fin est égale au début est valide : c'est une fermeture d'un seul jour, et elle compte 1 jour.

---

## 4. Architecture technique

- Local-first : les données sont stockées et fonctionnelles directement sur le téléphone, sans dépendance à une connexion internet permanente.
- Sauvegarde Cloudflare KV, silencieuse : pas de consultation ni de modification croisée en temps réel depuis un ordinateur.
- Import lors d'un changement d'appareil, via un code unique généré à la première utilisation, servant de clé pour retrouver la sauvegarde Cloudflare KV.
- PWA (Progressive Web App), installable sur l'écran d'accueil du téléphone, sans passer par l'App Store.
