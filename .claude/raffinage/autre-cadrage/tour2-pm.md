# Tour 2 — PM produit — cadrage `autre`

## RÉPONSE AUX OBJECTIONS

1. **2 itérations contre 4** — j'accepte **2** : sous REMPLACE (C3/C6), *ajouter* et *modifier* sont **la même écriture atomique** sur `ajustement-autre/<jour>` ; ma réserve *(ii)* reposait sur une distinction qui n'existe plus. It3 absorbée : l'enveloppe rend le total inchangé **de fait**, il n'y a rien à démontrer en plus. Mais **2 < le plancher de 3** de `/cadrer` — je demande une **dérogation utilisatrice explicite** (précédent `reglages` = 1, décision 16). Sans dérogation, je ne gonfle pas à 3 artificiellement : je fais trancher l'utilisatrice.
2. **C3, le cumul qui cesse de tiquer** — **inacceptable tel quel** : un cumul qui se fige sous les yeux de l'artisane sans signal est une donnée **trompeuse en direct**. Je ne rouvre pas KR-021 (REMPLACE reste la règle) ; j'ajoute une **garde à C6** — `ajusterAutreDuJour` **refuse** un jour dont l'« Autre » est actif (`chrono/intervalle-actif`), cohérent avec mon hors-périmètre du tour 1. **Sans cette garde : veto sur it1.**
3. **« Image d'`EntreeJournee.dureeCumuleeMs` » contre l'espace de clés distinct** — **même cible.** Ma phrase visait l'**invariant produit** (une lecture, jamais deux totaux divergents), pas le mécanisme de stockage — la clé distincte est son terrain, pas le mien. Pas de collision.
4. **L'écran porteur** — ni l'Accueil (marge nulle, hors mon terrain) ni `creneaux` (veto TL). L'artisane entre par le **menu burger** (chrome existant, hors budget de hauteur) → **route dédiée neuve** (écart assumé, table de routes), écran **liste antichronologique de journées** (CA-LST-1/2/5/6/7) où elle pose et édite l'h:mm.

## MES OBJECTIONS

- « ajouter/modifier = deux mécaniques » : **RETIRÉE** — REMPLACE les fusionne.
- Réserve *(ii)* it1/it2 distincts : **RETIRÉE** — même motif.
- Réserve *(i)* `CA-XXX-n` avant raffinage : **MAINTENUE**, partagée par la QA.
- Écran = chemin contextuel Accueil : **RETIRÉE**, remplacée par menu burger + route dédiée.
- Hors-périmètre « Autre en cours » : **DURCIE EN VETO** — garde structurelle obligatoire en it1.
- Nombre d'itérations < 3 : **MAINTENUE** — process, pas produit ; dérogation requise.

## DÉCOUPAGE FINAL (sous réserve de dérogation sur le nombre)

1. « L'artisane pose une durée "Autre" en h:mm sur une journée passée (sans intervalle « Autre » actif) et la voit dans le cumul du jour, ventilation comprise. » — C1–C8 + garde jour-actif + écran liste.
2. « L'artisane retire un ajustement et retrouve le temps mesuré, avec confirmation et états vides couverts. » — retrait, CA-FRM-1, KR-069 sur persisté, CA-LST-7.

## VERDICT

**Recevable sous réserve** : CA-AUT-1/2/3 créés avant le raffinage d'it1 ; **garde jour-actif** ajoutée à C6 ; **dérogation utilisatrice explicite** pour 2 itérations (sinon retour à 3).
