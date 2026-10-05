# Module Vente aux Enchères (البتة), Inventaire (الإحصاء) & Contrôle d'Accès

Documentation des livrables : architecture UI/UX par rôle, modèle de données et endpoints sécurisés.

---

## 1. Architecture des composants UI/UX selon les rôles

### Matrice des écrans

| Écran | Route | Agent (lecture) | Admin (complet) |
|---|---|---|---|
| Recherche d'un bien | `/dashboard` | ✓ consultation, saisie entrée/sortie | ✓ + bouton **Supprimer** |
| États & impressions | `/reports` | ✓ impression + export Excel | ✓ |
| Vente aux enchères (البتة) | `/auction` | ✓ lecture seule (badge « Lecture seule » affiché) | ✓ créer sessions, valider éligibilité, saisir résultats, paiement, bon de sortie |
| Inventaire fourrière (الإحصاء) | `/inventory` | ✓ lecture + **comptage physique** (présent/absent) | ✓ lancer campagne, clôturer, ajuster les écarts |
| Journal d'audit | `/audit` | ✗ route visible mais accès refusé (403 côté API) | ✓ |

### Règles d'affichage appliquées

- **Boutons « Supprimer » masqués** pour les agents (non rendus dans le DOM, pas seulement désactivés) — Dashboard (fiche du bien), lots de vente, enregistrements d'inventaire.
- **Badge « Lecture seule : saisie réservée à l'administrateur »** affiché en haut des écrans Enchères pour les agents.
- **Le lien « Journal d'audit »** n'apparaît dans la navigation que pour les administrateurs.
- Le rôle est déterminé côté client via `user.role` (hook `useAuth`) pour l'UI, et **toujours revalidé côté serveur** (l'UI n'est qu'un confort, jamais la sécurité).

---

## 2. Modèle de données (Convex / NoSQL — `src/convex/schema.ts`)

### `users` (table Convex Auth, étendue)
| Champ | Type | Note |
|---|---|---|
| `name`, `email`, `image`, `isAnonymous` | string/bool | gérés par Convex Auth |
| `role` | `admin` \| `user` \| `member` | `admin` = superviseur ; `user`/`member` = agent |

### `items` (biens saisis)
`reference` (BS-2026-0001), `label`, `category` (automobile/moto/velo/electromenager/outil/autre), `plateNumber`, `brand`, `model`, `color`, `ownerName`, `ownerPhone`, `status`, `locationId`, `enteredAt`, `exitedAt`, `exitReason`, `exitPvNumber`, `exitReceiptNumber`, `legalDays`, `saleEligibleAt`.

**Statuts du cycle de vie** : `en_stock` → `eligible_vente` → `vendu` (ou `sorti` pour restitution/enlèvement/transfert).

### `auctionSessions` (Sessions_Encheres)
| Champ | Type | Note |
|---|---|---|
| `reference` | string | `ENCH-2026-001` (auto) |
| `referencePv` | string | référence du PV / arrêté municipal |
| `saleDate` | number | date + heure de la vente |
| `location` | string | lieu de la vente |
| `status` | `planifiee` \| `en_cours` \| `cloturee` | |
| `createdBy`, `createdAt`, `notes` | — | audit de création |

Index : `status`, `saleDate`.

### `auctionLots` (Lots_Encheres)
| Champ | Type | Note |
|---|---|---|
| `sessionId` | id → auctionSessions | |
| `itemId` | id → items | bien mis en vente |
| `lotNumber` | number | n° du lot dans la session |
| `startingPrice` | number | mise à prix |
| `salePrice` | number? | prix d'adjudication |
| `status` | `en_vente` \| `adjuge` \| `invendu` \| `retire` | |
| `bidderId` | id → bidders? | adjudicataire |
| `paymentJustified` | boolean? | débloque le bon de sortie |
| `releasedAt` | number? | sortie de fourrière effective |

Index : `sessionId`, `itemId`.

### `bidders` (Adjudicataires)
`fullName`, `cin` (index unique applicatif — réutilisation par CIN), `phone`, `address`, `createdAt`.

### `inventoryCampaigns` (Inventaires)
`reference` (INV-2026-001), `startedAt`, `closedAt?`, `status` (`ouverte`|`cloturee`), `openedBy`, `closedBy`. Index : `status`.

### `inventoryCounts` (lignes de comptage)
`campaignId`, `itemId`, `expected` (snapshot système), `found?` (comptage physique), `countedBy`, `countedAt`, `adjusted` (écart traité à la clôture). Index : `campaignId`, `itemId`.

### `auditLogs` (Audit_Logs — append only)
`userId`, `userName`, `actionType` (suppression, validation_vente, ajustement_inventaire, ouverture_inventaire, sortie_vente, validation_paiement, creation_session, ajout_lot…), `entityType`, `entityId`, `details`, `oldData` (JSON), `newData` (JSON), `ipAddress`, `timestamp` (index desc).

### `movements`, `locations`
Historique entrées/sorties et emplacements physiques (inchangés, cf. version 1).

---

## 3. Endpoints (fonctions Convex) et contrôle des rôles

Convex remplace un backend REST classique : chaque `mutation`/`query` est un endpoint typé appelé via WebSocket/HTTP. Le « middleware » de rôle est implémenté dans `src/convex/rbac.ts` (`requireUser` → 401, `requireAdmin` → 403).

### Enchères — `src/convex/auction.ts`

| Endpoint | Type | Accès | Rôle min. |
|---|---|---|---|
| `listSaleCandidates` | query | public authentifié | agent (lecture) |
| `listEligibleItems` | query | public authentifié | agent (lecture) |
| `listSessions` / `getSession` | query | public authentifié | agent (lecture) |
| `listBidders` | query | public authentifié | agent (lecture) |
| `getAuctionPv` | query | `requireUser` | agent (lecture) |
| `approveForSale` | mutation | `requireAdmin` | **admin** — validation « En fourrière » → « Éligible à la vente » |
| `createSession` | mutation | `requireAdmin` | **admin** |
| `addLot` | mutation | `requireAdmin` | **admin** — association lot + mise à prix |
| `removeLot` | mutation | `requireAdmin` | **admin** — suppression d'un lot |
| `setSessionStatus` | mutation | `requireAdmin` | **admin** — planifiée/en cours/clôturée |
| `recordLotResult` | mutation | `requireAdmin` | **admin** — adjudé/invendu/retiré + prix + adjudicataire |
| `justifyPayment` | mutation | `requireAdmin` | **admin** — débloque le bon de sortie |
| `releaseSoldItem` | mutation | `requireAdmin` | **admin** — sortie de fourrière, statut « vendu » |
| `listAuditLogs` | query | `requireAdmin` | **admin** |

### Inventaire — `src/convex/inventory.ts`

| Endpoint | Type | Accès | Rôle min. |
|---|---|---|---|
| `getActiveCampaign` / `listCampaigns` | query | `requireUser` | agent (lecture) |
| `getCampaignCounts` / `getCampaignStats` | query | `requireUser` | agent (lecture) |
| `recordCount` | mutation | `requireUser` | **agent** — comptage physique présent/absent |
| `openCampaign` | mutation | `requireAdmin` | **admin** — snapshot des biens attendus |
| `closeCampaign` | mutation | `requireAdmin` | **admin** — validation des écarts, ajustements |

### Biens — `src/convex/assets.ts`

| Endpoint | Type | Accès |
|---|---|---|
| `searchItems`, `getItem`, `listLocations`, `getStats` | query | agent (lecture) |
| `registerEntry`, `registerExit`, `reenterItem` | mutation | agent |
| `deleteItem` | mutation | `requireAdmin` (**403** pour agent) + audit |

### Comportement des erreurs

- Non connecté → `Error("401: Authentification requise")`
- Agent sur action admin → `Error("403: Action réservée à l'administrateur")` (équivalent Forbidden HTTP)
- Règles métier → message explicite (ex. « Délai légal non dépassé : 90 jours de garde minimum requis », « Le paiement doit être justifié avant la délivrance du bon de sortie »)

### Journalisation automatique

Toute mutation sensible écrit dans `auditLogs` : qui (`userName`), quoi (`actionType`, `entityType`, `entityId`), quand (`timestamp`), anciennes/nouvelles valeurs (`oldData`/`newData` en JSON). L'adresse IP n'est pas exposée par Convex côté fonction ; le champ `ipAddress` est prévu et alimentable via un HTTP action dédié si nécessaire.

---

## 4. Flux métier implémentés

**Vente aux enchères (البتة)** :
1. Un bien `en_stock` dépasse 90 jours → apparaît dans « Biens éligibles » (onglet candidats, badge jours de garde).
2. Admin valide → statut `eligible_vente` + date (`saleEligibleAt`), tracé en audit.
3. Export Excel de la liste éligible pour l'expert / commissaire-priseur.
4. Admin crée une session (PV/arrêté obligatoire, date, lieu) → associe des lots avec mise à prix.
5. Jour J : admin démarre la session → saisie rapide des résultats (Adjugé/متبت avec prix + adjudicataire Nom/CIN/Téléphone/Adresse ; Invendu/غير مباع ; Retiré/سحب).
6. Admin justifie le paiement → bon de sortie débloqué → livraison : bien passé en `vendu` (مباع بالبتة), mouvement de sortie créé, PV d'adjudication imprimable (A4).

**Inventaire (الإحصاء)** :
1. Admin lance une campagne → snapshot de tous les biens attendus (`en_stock` + `eligible_vente`).
2. Agents comptent physiquement (présent/absent) — recherche par référence/plaque.
3. Statistiques live (attendus / comptés / présents / absents / restants).
4. Clôture admin (comptage complet exigé) → biens absents marqués `sorti` avec mouvement « Écart d'inventaire », lignes `adjusted`, audit.
