# Inventaire des textes de l'interface

> **À quoi sert ce fichier.** L'artisane trouve qu'il y a trop de blabla. Ce document liste **tout ce que l'application écrit à l'écran**, écran par écran, pour qu'elle puisse trancher ligne par ligne. Relevé le **2026-08-28** sur le code livré (0.3.13 + le lot du jour).
>
> **Comment s'en servir.** La colonne **Décision** est vide exprès. Écris dedans `SUPPR`, `GARDE` ou une réécriture. Ce fichier devient alors l'entrée d'un prompt de modification — il n'y aura rien à retrouver dans le code, chaque ligne porte déjà son fichier.
>
> **Ce que veut dire la colonne « Verrou ».** Certains textes sont **exigés par un critère d'acceptance** (`CA-XXX-n`, `docs/Atelier - critères d'acceptance.md`). Les couper reste possible — mais ça **amende le critère**, et la correction se fait dans le document de critères d'abord, jamais dans le code seul. Une case vide = aucun verrou, le texte se coupe sans rien casser ailleurs.
>
> **Ce qui n'est PAS listé ici** : les messages d'erreur techniques qui `throw` (jamais affichés à l'artisane — donnée corrompue, défaut d'appelant), les identifiants de champ, les tracés d'icônes. Les **noms accessibles** (lus par un lecteur d'écran, invisibles à l'œil) sont listés à part en fin de document : les couper n'allège pas l'écran et casse l'accessibilité.

---

## 1 · Accueil

Fichiers : `features/chronometre/components/` — `FormulaireCreation.tsx`, `CarteSeanceActive.tsx`, `HeroEmptyAction.tsx`, `GabaritsSeance.tsx`, `BlocCumulJour.tsx`.

| Texte affiché | Où | Quand | Verrou | Décision |
|---|---|---|---|---|
| **Quelle création ?** | Titre du formulaire | toujours | CA-CHR-3 | |
| **Un petit pas aujourd'hui, un métier demain.** | Sous-titre, sous le titre | toujours | — | |
| *vache, mobile forêt…* | Placeholder du champ | champ vide | CA-CHR-3 | |
| **Choisis un nom de création** | Libellé du bouton Démarrer, atténué | champ vide | CA-CHR-3, CA-FRM-1 | |
| **Démarrer** | Libellé du bouton, actif | champ rempli | CA-CHR-3 | |
| **Aucune proposition pour cette saisie — tu peux continuer à la valider.** | Panneau du menu d'autocomplétion | frappe sans correspondance | CA-CAT-4 | |
| **Démarre une création ci-dessus pour la voir ici.** | Placard de la zone d'action | aucune séance en cours | CA-CHR-2 | |
| **Autre** | Bouton du temps « Autre » | toujours | CA-CHR-6 | |
| **En cours** | Pilule d'état du bouton « Autre » | « Autre » tourne | CA-CHR-6 | |
| **Arrêter « Autre »** | Libellé du bouton « Autre » actif | « Autre » tourne | CA-CHR-6 | |
| **Pause** | Pilule d'action de la carte de séance | séance en cours | CA-CHR-5 | |
| **Reprendre** | Pilule d'action de la carte | séance en pause | CA-CHR-5 | |
| **En cours** / **En pause** / **En attente · autre en cours** | Mot d'état de la carte | selon l'état | CA-CHR-5 | |
| **Échec de l'enregistrement. Réessaie.** | Bandeau d'erreur | écriture refusée | — | |
| *(date du jour, ex. « Mardi 4 août »)* | En-tête, bloc du cumul | toujours | CA-CHR-1 | |
| *(cumul du jour, ex. « 2 h 15 »)* | En-tête, sous la date | toujours | CA-CHR-1 | |

> Retiré le 2026-08-28 : le bloc **« Les créations les plus courantes »** et sa rangée de pastilles.

---

## 2 · Terminer la séance

Fichiers : `features/cloture/components/` — `FormulaireSeance.tsx`, `BlocJournees.tsx`, `BlocActionsSeance.tsx`, `BlocDemarrageSeance.tsx`, `BlocReprendreSeance.tsx`, `EcranCloture.tsx` + `hooks/useFormulaireSeance.ts`.

| Texte affiché | Où | Quand | Verrou | Décision |
|---|---|---|---|---|
| **Objets** | Libellé de la quantité | toujours | CA-FIN-2 | |
| **Prix / objet** | Libellé du prix | toujours | CA-FIN-3 | |
| *28* | Placeholder du prix | champ vide | — | |
| **Ce que rapporte 1 objet par heure** | Micro-libellé du bandeau de taux | toujours | CA-FIN-5 | |
| **… % du SMIC** | Pastille dans le bandeau | toujours | CA-FIN-6 | |
| **Fabrication** | Libellé de la carte du temps total | toujours | CA-FIN-7 | |
| **Journées de travail** | Titre de la section jour par jour | toujours | CA-FIN-7 | |
| **Le prix doit être supérieur à 0** | Message du garde-fou | prix invalide | CA-FIN-4, CA-FRM-1 | |
| **Enregistrer et terminer** | CTA principal | séance en cours | CA-FIN-1, CA-FRM-2 | |
| **Enregistrer** | CTA principal | séance déjà terminée | CA-FRM-2 | |
| **Terminer la séance ?** | Titre du dialogue | tap sur le CTA | CA-FIN-8 | |
| **Le chronomètre s'arrête et la rentabilité est calculée. La séance reste modifiable ensuite.** | Corps du dialogue | idem | CA-FIN-8 | |
| **Terminer** | Bouton de confirmation | idem | CA-FIN-8 | |
| **Modifier la séance ?** | Titre du dialogue | édition d'une séance close | CA-FIN-8 | |
| **Changer la quantité ou le prix unitaire recalcule la rentabilité de la séance.** | Corps du dialogue | idem | CA-FIN-8 | |
| **Modifier** | Bouton de confirmation | idem | CA-FIN-8 | |
| **Annuler** | Bouton d'annulation, tous dialogues | tout dialogue | CA-FIN-8, § 10 | |
| **Archiver** | Bouton d'action au pied | séance terminée | CA-LST-9 | |
| **Archiver cette séance ?** | Titre du dialogue | tap sur Archiver | CA-LST-9 | |
| **« … » disparaît de la liste des séances terminées mais reste comptée dans les rapports et les moyennes.** | Corps du dialogue | idem | CA-LST-9 | |
| **Supprimer** | Bouton d'action au pied | toujours | CA-LST-9 | |
| **Supprimer définitivement ?** | Titre du dialogue | tap sur Supprimer | CA-LST-9 | |
| **« … » disparaît, avec les journées de travail rattachées. Le temps « Autre » lié reste compté dans les statistiques.** | Corps du dialogue | idem | CA-LST-9 | |
| **Reprendre cette séance** | Bouton | séance terminée | CA-LST-8 | |
| **Enregistrer et démarrer** | CTA | séance jamais démarrée | CA-LST-8 | |
| **Démarrer la séance** | Sous-titre d'en-tête | séance jamais démarrée | — | |
| **Éditer la séance** | Sous-titre d'en-tête | séance terminée | — | |
| **Aucun temps de fabrication enregistré pour l'instant.** | Sous le bloc de démarrage | séance jamais démarrée | § Empty states | |

---

## 3 · Production *(liste des séances)*

Fichiers : `features/production/components/` — `EcranProduction.tsx`, `LigneSeance.tsx`, `EtatVideProduction.tsx`, `DialogueSuppressionSeance.tsx`, `BoutonCreerSeance.tsx`.

| Texte affiché | Où | Quand | Verrou | Décision |
|---|---|---|---|---|
| **En cours** / **En pause** / **Dernier jour travaillé** / **Pas encore démarrée** | Sous-texte de chaque ligne | selon le statut | CA-LST-1 | |
| **Suppr.** | Action révélée au balayage | balayage d'une ligne | CA-LST-3 | |
| **Aucune création enregistrée** | Titre de l'état vide | liste vide | CA-LST-6 | |
| **Commence une séance pour la voir apparaître ici.** | Corps de l'état vide | liste vide | CA-LST-6 | |
| **+ Nouvelle création** | CTA de l'état vide | liste vide | CA-LST-6 | |
| **Supprimer définitivement ?** | Titre du dialogue | tap sur Suppr. | CA-LST-9 | |
| **« … » disparaît, avec les journées de travail rattachées. Le temps « Autre » lié reste compté dans les statistiques.** | Corps du dialogue | séance non démarrée / terminée | CA-LST-9 | |
| **« … » disparaît et son chronomètre s'arrête ; les journées de travail rattachées disparaissent avec elle. Le temps « Autre » lié reste compté dans les statistiques.** | Corps du dialogue | séance en cours | CA-LST-9 | |
| **Supprimer** | Bouton de confirmation | idem | CA-LST-9 | |

---

## 4 · Nouvelle séance

Fichier : `features/production/components/EcranNouvelleSeance.tsx`.

| Texte affiché | Où | Quand | Verrou | Décision |
|---|---|---|---|---|
| **Référence** | Libellé au-dessus du champ | toujours | CA-LST-5 | |
| *vache, mobile forêt…* | Placeholder | champ vide | — | |
| **Aucune proposition pour cette saisie — tu peux continuer à la valider.** | Panneau du menu | frappe sans correspondance | CA-CAT-4 | |
| **Créer et démarrer** | CTA principal | toujours | CA-LST-5 | |
| **Créer sans démarrer** | CTA secondaire | toujours | CA-LST-5 | |

> Retiré le 2026-08-28 : la **rangée de pastilles** et son texte d'invitation « Fabrique tes premières créations pour les voir apparaître ici. »

---

## 5 · Marchés / Boutiques *(liste des créneaux)*

Fichiers : `features/creneaux/components/` — `EcranCreneaux.tsx`, `LigneCreneau.tsx`, `EtatVideCreneaux.tsx`, `BoutonCreerCreneau.tsx` + `utils/textesCreneau.ts`.

| Texte affiché | Où | Quand | Verrou | Décision |
|---|---|---|---|---|
| **Marché** / **Boutique** | Étiquette de chaque ligne | toujours | CA-FRM-4 | |
| **Suppr.** | Action révélée au balayage | balayage | CA-LST-3 | |
| **Aucun créneau enregistré** | Titre de l'état vide | liste vide | CA-LST-6 | |
| **Enregistre un marché ou une boutique pour le voir apparaître ici.** | Corps de l'état vide | liste vide | CA-LST-6 | |
| **+ Nouveau créneau** | CTA de l'état vide | liste vide | CA-LST-6 | |
| **Supprimer ce créneau ?** | Titre du dialogue | tap sur Suppr. | CA-LST-9 | |
| **… du …, …h–…h (…) sera retiré du temps de travail compté.** | Corps du dialogue | idem | CA-LST-9 | |
| **Supprimer** | Bouton de confirmation | idem | CA-LST-9 | |

---

## 6 · Nouveau créneau · Modifier le créneau

Fichiers : `features/creneaux/components/` — `EcranFormulaireCreneau.tsx`, `ChampsHoraires.tsx` + `hooks/useSaisieCreneau.ts`.

| Texte affiché | Où | Quand | Verrou | Décision |
|---|---|---|---|---|
| **Type** | Micro-libellé | toujours | CA-FRM-4 | |
| **Marché** / **Boutique** | Segments du contrôle | toujours | CA-FRM-4 | |
| **Lieu** | Micro-libellé | toujours | CA-FRM-3 | |
| *Marché de Cluny* | Placeholder du lieu | champ vide | — | |
| **Date** | Micro-libellé | toujours | CA-FRM-3 | |
| **Début** / **Fin** | Micro-libellés des heures | toujours | CA-FRM-3 | |
| **Durée comptée** | Libellé du bloc de durée | toujours | CA-FRM-3 | |
| **La fin doit suivre le début** | Message du garde-fou | fin ≤ début | CA-FRM-3, CA-FRM-1 | |
| **Ajouter le créneau** | CTA en création | création | CA-FRM-2 | |
| **Enregistrer le créneau** | CTA en édition | édition | CA-FRM-2 | |
| **Supprimer ce créneau** | Bouton au pied | édition | CA-LST-9 | |

---

## 7 · Vacances *(liste des périodes)*

Fichiers : `features/vacances/components/` — `EcranVacances.tsx`, `LignePeriode.tsx` + `utils/textesPeriode.ts`.

| Texte affiché | Où | Quand | Verrou | Décision |
|---|---|---|---|---|
| **Les vacances ne sont pas du temps de travail : elles servent à ce que les graphiques ne montrent pas de vide.** | Phrase permanente, sous l'en-tête | **toujours**, liste vide comprise | — | |
| **Aucune période enregistrée pour l'instant.** | État vide | liste vide | CA-LST-6 | |
| **+ Ajouter une période de vacances** | CTA de l'état vide | liste vide | CA-LST-6 | |
| **Suppr.** | Action révélée au balayage | balayage | CA-LST-3 | |
| **Supprimer cette période ?** | Titre du dialogue | tap sur Suppr. | CA-LST-9 | |
| **Supprimer** | Bouton de confirmation | idem | CA-LST-9 | |

> La phrase permanente est le plus long texte non actionnable de l'application. Aucun critère ne l'impose.

---

## 8 · Nouvelle période · Modifier la période

Fichier : `features/vacances/components/EcranPeriodeVacances.tsx`.

| Texte affiché | Où | Quand | Verrou | Décision |
|---|---|---|---|---|
| **Motif** | Micro-libellé | toujours | CA-FRM-5 | |
| **(facultatif)** | À côté de « Motif » | toujours | CA-FRM-5 | |
| *Fermeture de l'atelier* | Placeholder du motif | champ vide | — | |
| **Début** / **Fin** | Micro-libellés | toujours | CA-FRM-5 | |
| **Durée** | Libellé du bloc de durée | toujours | — | |
| **Choisis une date de début** | Garde-fou, 1ᵉʳ manque | début vide | CA-FRM-1 | |
| **Choisis une date de fin** | Garde-fou, 2ᵉ manque | fin vide | CA-FRM-1 | |
| **La fin doit suivre le début** | Garde-fou, 3ᵉ manque | fin < début | CA-FRM-5, CA-FRM-1 | |
| **Ajouter la période** | CTA en création | création | CA-FRM-2 | |
| **Enregistrer la période** | CTA en édition | édition | CA-FRM-2 | |
| **Supprimer cette période** | Bouton au pied | édition | CA-LST-9 | |

---

## 9 · Catalogue

Fichiers : `features/catalogue/components/` — `EcranCatalogue.tsx`, `LigneCatalogue.tsx`, `BoutonAjouterModele.tsx`.

| Texte affiché | Où | Quand | Verrou | Décision |
|---|---|---|---|---|
| **Aucun modèle pour l'instant. Ajoute-en un avec « + », ou termine une séance : la création et son prix s'inscrivent tout seuls dans la liste.** | État vide | catalogue vide | CA-CAT-1, CA-LST-6 | |
| **Ajouter un modèle** | Bouton « + » de l'en-tête | toujours | CA-CAT-1 | |

> Le plus long texte d'état vide de l'application — trois propositions dans une phrase.

---

## 10 · Modèle d'objet *(fiche d'une création)*

Fichiers : `features/catalogue/components/` — `EcranModele.tsx`, `FicheModele.tsx` + `hooks/useFormulaireModele.ts`.

| Texte affiché | Où | Quand | Verrou | Décision |
|---|---|---|---|---|
| **Nouveau modèle** | Titre visible | création | CA-CAT-2 | |
| **Fiche du modèle** | Titre visible | consultation | CA-CAT-3 | |
| **Nom de la création** | Micro-libellé | toujours | CA-CAT-2 | |
| *Vache* | Placeholder du nom | champ vide | — | |
| **Prix unitaire** | Micro-libellé | toujours | CA-CAT-2 | |
| *28* | Placeholder du prix | champ vide | — | |
| **Indique un nom de création** | Garde-fou, 1ᵉʳ manque | nom vide | CA-CAT-2, CA-FRM-1 | |
| **Le prix doit être supérieur à 0** | Garde-fou, 2ᵉ manque | prix invalide | CA-CAT-2, CA-FRM-1 | |
| **Ce nom existe déjà** | Garde-fou | homonyme actif | CA-CAT-2 | |
| **Ajouter le modèle** | CTA | création | CA-FRM-2 | |
| **Cette création a déjà été fabriquée : son nom ne se modifie plus.** | Sous le champ nom | nom verrouillé | CA-CAT-5 | |
| **Cette création n'a jamais été fabriquée : rien n'est rattaché à son nom, elle peut disparaître.** | Sous les boutons d'action | jamais fabriquée | CA-CAT-5 | |
| **Cette création a déjà été fabriquée : elle ne peut pas être supprimée. L'archiver la retire de la liste et des choix de nom, ses séances restent comptées.** | Sous les boutons d'action | déjà fabriquée | CA-CAT-5, CA-CAT-6 | |
| **Supprimer ce modèle** | Bouton | jamais fabriquée | CA-CAT-5 | |
| **Supprimer ce modèle ?** | Titre du dialogue | tap | CA-CAT-5 | |
| **« … » n'a jamais été fabriquée. Le modèle disparaît de la liste.** | Corps du dialogue | idem | CA-CAT-5 | |
| **Archiver ce modèle** | Bouton | déjà fabriquée | CA-CAT-6 | |
| **Archiver ce modèle ?** | Titre du dialogue | tap | CA-CAT-6 | |
| **« … » a déjà été fabriquée : elle ne peut pas être supprimée. Elle disparaît de la liste, ses séances restent comptées.** | Corps du dialogue | idem | CA-CAT-6 | |

> **Trois phrases disent la même chose sur cet écran** : le texte sous le nom, le texte sous les boutons, et le corps du dialogue. C'est le plus gros gisement de blabla de l'application.

---

## 11 · Réglages

Fichier : `features/reglages/components/EcranReglages.tsx` + `hooks/useSaisieSmic.ts`.

| Texte affiché | Où | Quand | Verrou | Décision |
|---|---|---|---|---|
| **SMIC horaire de référence** | Micro-libellé | toujours | CA-SET-1 | |
| **€/h** | Suffixe du champ | toujours | CA-SET-1 | |
| **Seuil de comparaison de la rentabilité. Au-dessus : lime moss. En dessous : orange flamme.** | Texte explicatif | toujours | — | |
| **Le SMIC doit être supérieur à 0** | Garde-fou | valeur invalide | CA-SET-1, CA-FRM-1 | |

> Le texte explicatif nomme deux **couleurs** que l'artisane ne voit nulle part écrites ailleurs.

---

## 12 · Statistiques

**Écran non construit.** `statistiques` (feature 8) n'est pas encore cadrée : elle n'a même pas de route — seule son **entrée de menu** existe (`ENTREES_MENU`, `src/routes.ts`), et elle ne mène nulle part. Aucun texte à décider ici : ils s'écriront à son cadrage, et ce document sera la référence de ton (`CA-STA-1→6`).

---

## 13 · Menu principal *(commun à tous les écrans)*

Fichier : `brain/components/MenuPrincipal.tsx` + `src/routes.ts`.

| Texte affiché | Où | Quand | Verrou | Décision |
|---|---|---|---|---|
| **Atelier Artisan** | Marque, en tête du menu | menu ouvert | — | |
| **Statistiques · Production · Marchés / Boutiques · Vacances · Catalogue · Réglages** | Six entrées | menu ouvert | CA-NAV-2 | |

---

## 14 · Noms accessibles *(invisibles à l'œil)*

Lus par un lecteur d'écran, **jamais affichés**. Les couper n'allège aucun écran et casse CA-A11Y-2. Listés pour que la question ne se repose pas.

`Ouvrir le menu` · `Fermer le menu` · `Menu principal` · `Retour` · `Fermer` · `Référence de la création` · `Terminer la séance {nom}` · `Pause · {nom}, en cours` · `Reprendre {nom}, en pause` · `Reprendre {nom}, arrête « Autre »` · `{libellé}, {rang} sur {total}` · `Démarrer {nom}` · `Temps du {jour}` · `Diminuer {grandeur}` · `Augmenter {grandeur}` · `Lieu du créneau` · `Nouvelle création` *(région)* · `Séances en cours` *(région)*

---

## Ce que le relevé fait apparaître

1. **Les dialogues de confirmation pèsent le plus lourd** — 9 corps de dialogue, tous en une à deux phrases, chacun expliquant ce qui disparaît **et** ce qui reste. C'est le motif imposé par `CLAUDE.md` § Dangerous Actions, appliqué partout à l'identique.
2. **La fiche de modèle dit trois fois la même chose** (§ 10) — un texte sous le champ, un sous les boutons, un dans le dialogue.
3. **Deux phrases n'ont aucun verrou et sont purement pédagogiques** : la phrase permanente des Vacances (§ 7) et le texte explicatif des Réglages (§ 11).
4. **Les états vides ont trois formes de longueur très différentes** — deux lignes (Production, Créneaux), une ligne (Vacances), une phrase à trois propositions (Catalogue). Ils ne sont pas homogènes.
5. **Aucun texte n'est dupliqué à l'identique entre deux écrans** hors motifs partagés voulus (`Supprimer`, `Annuler`, `Suppr.`).
