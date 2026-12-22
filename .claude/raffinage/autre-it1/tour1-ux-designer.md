# Tour 1 — `ux-designer` — `autre` it1

**RISQUE** — Le bloc date + cumul de l'Accueil est à marge de hauteur **nulle** (741/741) et doit devenir une cible tactile ≥ 44 px **sans gagner un pixel**. Le risque réel : qu'on lui ajoute un padding « pour faire propre » ou une flèche décorative, et que l'écran déborde d'une ligne invisible en design mais réelle au build.

**OBJECTION** — Le § 7 ne fixe **aucun texte** pour l'écran neuf ni pour le refus CA-AUT-6 : la définition dit « le libellé nomme le manque » sans le nommer. Sans ce texte écrit ici, l'essaim invente une phrase — exactement ce que le contrat de design doit interdire.

**PROPOSITION**

1. `BlocCumulJour` devient `<button type="button">` en **réutilisant tel quel son padding actuel** : les deux lignes empilées mesurent déjà > 44 px de contenu, donc `min-height: 44px` (CA-A11Y-2) se satisfait **sans ajout de chrome** — pas de flèche, pas de bordure neuve.
2. Titre d'écran et libellé de ligne repris d'un **vocabulaire déjà établi** (« Temps « Autre » », déjà employé en clôture l.266) plutôt qu'inventés.
3. Texte de refus CA-AUT-6 écrit ci-dessous, sur le patron CA-FRM-1.
4. **Confirme le pré-arbitrage « liste sans borne »** : le motif de Marché / Boutique (l.409-431) est déjà un `overflow-y: auto` sans pagination. Un « 30 derniers jours » exigerait un « Voir plus » que le canonique ne porte **nulle part**, pour une volumétrie d'une ligne par jour qui ne justifie aucune virtualisation.

**VERDICT** — **recevable sous réserve** (textes ci-dessous à valider avant l'essaim).

---

## ANNEXE — contrat de design

**Écran neuf « Journées de travail »** (ouvert depuis le bloc cumul ; motif de liste emprunté à Marché / Boutique l.409-431)

- Titre d'en-tête : **`Temps « Autre »`** — Jost 600 (amendement 2026-08-28), jamais de Cormorant.
- Bouton retour : 44 × 44, `--color-ink`.
- Ligne (une par jour) : libellé jour au format existant `formaterLabelJour` (« lun. 3 août »), `--color-ink` ; durée à droite, Jost 600, `font-variant-numeric: tabular-nums`, `--color-ink`. Hauteur `--size-row-min` (56 px), fond `--color-surface`, rayon `--radius-field`.
- **État vide** : une ligne unique, invitante — « **Pas encore de journée enregistrée — elle apparaît dès ta première séance.** », `--color-ink-muted`, **même hauteur de ligne** que les vraies lignes, jamais un bloc plus petit.
- Cible tactile de ligne ≥ 44 px déjà couverte par `--size-row-min` = 56 px.

**Champ h:mm** (`ChampDureeHHMM`, `brain/components/`, extrait tel quel de `BlocJournees.tsx`)

- `aria-label` : `` `Temps du ${label}` `` — repris mot pour mot du composant actuel.
- `--size-input` (52 px), `--radius-field` (16 px), fond `--color-surface`.
- Repli hors barème (> 23:59) : durée en texte + mention `non ajustable`, `--color-ink-muted` — repris tel quel, aucun texte neuf.
- **Refus CA-AUT-6** : champ atténué (token de bouton atténué CA-FRM-1), libellé sous le champ — « **Arrête « Autre » avant d'ajuster ce jour.** ».

**Bloc cumul de l'Accueil, actionnable**

- `<button>` remplaçant le `<div>`, **mêmes enfants, même padding** — aucun ajout.
- `aria-label` : `Temps « Autre » par jour`.
- `min-height: 44px`, déjà couvert par le contenu.
- État pressé : `outline` interne (`outline-offset: -2px`) pour **ne pas grandir la boîte**.

**Pastille « Ajusté »** (remplace la pastille d'activité pulsée au même emplacement, jamais les deux)

- Texte exact : **`Ajusté`** · fond `--color-secondary` · pilule `border-radius: 999px` · **aucune animation**, contrairement au point pulsé qu'elle remplace.

Fichiers consultés : `Atelier Artisan.dc.html` (l.177-190, 227-294, 409-431) · `BlocJournees.tsx` · `BlocCumulJour.tsx` · `EcranAccueil.tsx` (l.295-339) · `couleurs.css`, `dimensions.css`.

**MANQUE** — texte définitif validé par l'utilisatrice pour le titre d'écran et le refus CA-AUT-6 (proposés ci-dessus, à confirmer, jamais à improviser en essaim).

---

*Note de l'orchestrateur (tour 3) : deux noms de tokens de cette annexe — `--color-text-on-secondary` et `--font-family-principale` — sont à vérifier avant d'entrer au plan ; et `--color-flame` proposé pour le libellé de refus contredit le § 7 du dossier (flame = retrait, it2) et le barème « Atténué » de CA-FRM-1. Arbitré au § désaccords du plan.*
