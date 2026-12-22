# Chrono Artisan

**« Est-ce que cet objet me rapporte plus que le SMIC ? »**

C'est la question d'une artisane qui fabrique des animaux en tissu et des mobiles. Cette application mobile y répond : elle chronomètre la fabrication, puis calcule ce que rapporte chaque objet par heure de travail.

![Trois écrans : l'accueil avec une séance en cours, la rentabilité d'une création, le rapport de la semaine](docs/captures/ecrans.png)

*Données inventées pour les captures.*

## Ce que fait l'application

- **Chronométrer** plusieurs créations en parallèle, avec un seul chronomètre actif à la fois. Fermer l'application ne perd rien.
- **Savoir si c'est rentable** : quantité, prix, et le gain horaire se compare au SMIC de référence.
- **Suivre tout le travail** : marchés, boutique, comptabilité et livraisons compris.
- **Relire la semaine, le mois ou l'année**, par catégorie et par création.

Elle s'installe depuis le navigateur et fonctionne hors ligne. Les données restent sur le téléphone : l'application ne fait aucun appel réseau.

Le détail est dans [docs/FONCTIONNALITES.md](docs/FONCTIONNALITES.md).

## Un calcul moins simple qu'il n'en a l'air

Une journée de dix heures en boutique, dont six passées à coudre, compte dix heures, pas seize. Mais l'objet cousu ce jour-là compte bien ses six heures, sinon il paraîtrait rentable à tort.

Que faire si deux créneaux se chevauchent ? Si la couture dépasse les heures d'ouverture ? Chaque cas a été tranché avec l'artisane et écrit avant d'être codé, avec les solutions écartées et la raison. C'est au point 14 du § 14 des [critères d'acceptation](docs/Atelier%20-%20crit%C3%A8res%20d'acceptance.md).

## Comment elle est construite

Le code est écrit par des agents (Claude Code). Mon travail : le besoin, les règles, les arbitrages et la validation.

1. **Cadrer.** Quatre agents (produit, technique, design, qualité) lisent la demande, se contredisent, puis un arbitrage retient ou rejette chaque objection.
2. **Valider.** Je relis le plan avant le code, et le résultat avant le commit.
3. **Coder.** Chaque agent ne touche que les fichiers de son lot.
4. **Vérifier.** Un commit est refusé si les types, le lint ou les tests échouent. Sur les calculs, des erreurs sont introduites exprès pour vérifier que les tests les voient : au moins 90 % doivent être détectées.

Pour voir la méthode sur un cas complet, suis la fonction « Temps Autre » :

- [les désaccords entre agents et leur arbitrage](.claude/raffinage/autre-cadrage/tour3-arbitrage.md) ;
- [le plan validé](.claude/raffinage/autre-it1.plan.md) ;
- [la revue, critère par critère](.claude/raffinage/autre-it1.revue.md).

Les [défauts trouvés](docs/journaux) sont consignés avec leur cause et leur test.

## Ce que j'en retiens

- **Ce dispositif est lourd.** Sur un autre projet, je suis revenu à un seul agent et à une validation humaine avant le code. J'en ai extrait les contrôles utiles dans [garde-fous](https://github.com/pierrecanthelou/garde-fous).
- **Les règles métier ont pris plus de soin que les écrans.** Les écrire avant le code a évité de laisser l'IA les deviner.
- **L'usage corrige le plan.** Des raccourcis prévus dès le départ ont été retirés : l'artisane ne s'en servait pas.

## Lancer le projet

```bash
npm install
npm run dev
npm test
```

React, TypeScript, Vite, Dexie (IndexedDB), Jest, Stryker. `src/brain/` porte les règles et les services, `src/features/` les écrans ; une fonctionnalité n'en importe jamais une autre, et ESLint le vérifie.

## À propos de cette version

Copie publique d'un projet privé, sans son historique. Le prénom de l'utilisatrice a été retiré, ainsi qu'un mode de prise de notes qui envoyait ses remarques vers une route sans authentification. Les autres dossiers de cadrage ne sont pas publiés : certains commentaires du code y renvoient encore.

La sauvegarde en ligne et les rapports périodiques ne sont pas construits. Vider les données du navigateur efface donc tout.
