# Tour 1 — QA — cadrage `autre`

**RISQUE** — Le dossier confirme deux trous d'observabilité : *(1)* aucun `CA-XXX-n` n'existe pour cette feature, donc « recevable » se jugerait sur une intention reformulée, pas sur un critère stable ; *(2)* KR-070 dit l'enveloppe non observable en terrain réel — un critère qui promettrait « le total du jour reste juste » serait invérifiable par jest/jsdom.

**OBJECTION** — L'intention cite CA-CHR-8 comme précédent alors que le dossier lui-même l'invalide (c'est CA-FIN-7). Tant que le doc de critères n'est pas corrigé, toute spec qui s'appuierait sur CA-CHR-8 introduit une deuxième vérité fausse — c'est un veto sur le terrain QA si ça arrive telle quelle en raffinage.

**PROPOSITION**

- Nouveaux critères à écrire **dans le doc de critères** (§ 14 pt 13, pas seulement `specification.json`) :
  - **CA-AUT-1** « saisie h:mm absolue, remplace le cumul du jour » — QA identique à CA-FIN-7 : poser `02:35` sur un jour à 20 min l'y met à 2 h 35.
  - **CA-AUT-2** « un "Autre" saisi un jour d'enveloppe ne change pas le total, il ventile » — QA : boutique 9h–19h + « Autre » saisi 3 h → total du jour inchangé, `sourcesPeriodeImpl` reflète la ventilation.
  - **CA-AUT-3** « chevauchement avec un intervalle chronométré du même jour : refusé ou fusionné — comportement **nommé**, pas silencieux ».
- **KR-074** — le jour dérivé de `debut` rendu saisissable rouvre KR-049. Parade : réécriture atomique `[remove, set]` si le jour change, test nommé.
- **KR-075** — une durée > `23:59` persistée doit passer par `estDureeRepresentableEnHHMM` avant rendu (KR-069) ; sans `ErrorBoundary`, la levée démonte tout. Test de non-régression sur BUG-100.
- `totaliserJourMs` et tout nouveau calcul de ventilation entrent dans `mutate` **au même commit** (KR-043/064). Aucune valeur de registre neuve ici, donc **pas de table dorée attendue** sauf si un seuil chiffré apparaît.
- Non-régression nommée : `statistiques` — test que `sourcesPeriodeImpl` remonte une entrée « Autre » saisie **sans code neuf** ; `chronometre` — CA-CHR-1 et CA-CHR-6 rejoués sans régression sur le bouton « Autre » de l'Accueil.

**VERDICT** — **recevable sous réserve** : correction de la référence CA-CHR-8 → CA-FIN-7 dans le doc de critères, et écriture des CA-AUT-1/2/3 ci-dessus avant que le raffinage d'itération ne s'appuie dessus.
