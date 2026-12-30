# API Goodfriends - Documentation

## Configuration

1. Importez `database.sql` dans votre base de données MySQL
2. Modifiez les paramètres dans `api/config.php` :
   - DB_HOST
   - DB_NAME
   - DB_USER
   - DB_PASS
   - JWT_SECRET (important pour la sécurité)

## Endpoints disponibles

### Naissance des contacts et des enfants

Les contacts et les enfants acceptent une `dateOfBirth` complète ou les champs `birthYear` et `birthYearEstimated`. Un `age` seul est converti en année estimée. Les dates complètes effacent les champs d'année partielle, et les valeurs invalides renvoient HTTP 400 avant toute modification du contact ou de ses enfants.

Appliquer `sql/2026-11-29_child_birth_year.sql` sur les bases existantes avant de déployer les modifications de `contacts.php`, `relationships.php` et `birth_information.php`. La migration des contacts (`sql/2026-11-29_contact_birth_year.sql`) reste nécessaire si elle n'a pas déjà été appliquée.

### Notes datées, idées cadeaux et rythme de contact

Appliquer `sql/2026-11-30_contact_notes_gifts.sql` avant de déployer `contacts.php`, `contact_notes.php`, `contact_gifts.php` et `contact_extras.php`.

- `contact_notes.php` : `GET` (toutes les notes de l'utilisateur, ou `?contactId=`), `POST` (création ; un `id` déjà connu de l'utilisateur met la note à jour), `PUT`, `DELETE ?id=`. Champs : `contactId`, `kind` (`note`, `move`, `job`, `family`, `health`, `other`), `content` (2000 caractères), `eventDate` + `datePrecision` (`day`, `month`, `year` ; ramenée au premier jour de la période), `remindOn`.
- `contact_gifts.php` : mêmes méthodes. Champs : `title`, `status` (`idea` ou `offered`), `budget`, `occasion`, `offeredOn` (ignoré pour une idée), `notes`.
- `contacts.php` : nouveau champ `contactFrequencyDays` (`null` = rythme par défaut de l'application, `0` = aucun rappel, sinon un nombre de jours jusqu'à 3650). Un client qui n'envoie pas le champ ne modifie pas la valeur enregistrée.

Les identifiants peuvent être fournis par l'application (8 à 50 caractères : lettres, chiffres, `_` et `-`) pour permettre une création hors ligne rejouable sans doublon.

### Liaison d'un ami GoodFriends à un contact existant

Appliquer `sql/2026-11-30_friend_contact_linking.sql` avant de déployer `friend_requests.php`, `friend_contacts.php` et `contacts.php`.

- `POST friend_requests.php?action=send` accepte `contactId` : le contact déjà créé que l'expéditeur relie à ce futur ami (mémorisé dans `sender_contact_id`).
- `POST friend_requests.php?action=accept` accepte `linkContactId` (contact du destinataire à relier) ou `createNew: true` (créer un nouveau contact sans chercher de correspondance). Sans l'un ni l'autre, le contact est reconnu par compte déjà relié, puis e-mail, puis téléphone (comparaison sur les 9 derniers chiffres) ; à défaut un contact est créé. La réponse indique `contactCreated`.
- Un contact existant est seulement relié : ses informations ne sont jamais modifiées. Les informations du profil qui lui manquent (e-mail, téléphone, date de naissance, photo) sont proposées via `contacts.php?action=link-proposals` (`GET` liste, `POST {contactId, fields}` applique les champs acceptés sans remplacer un champ rempli, `DELETE ?contactId=` ignore).

### Performances

`GET contacts.php`, `GET messages.php?action=conversations` et `GET group_chats.php` (liste) font un nombre fixe de requêtes SQL, quel que soit le nombre de contacts, de messages ou de groupes. `GET group_chats.php?action=messages&id=<groupId>` renvoie les 50 derniers messages (du plus ancien au plus récent) ; `&before=<createdAt>&beforeId=<id>` renvoie la page précédente, comme pour `messages.php?action=conversation`. Les réponses JSON de plus de 1 Ko sont compressées en gzip quand le client l'accepte (`sendResponse` dans `config.php`). Appliquer `sql/2026-11-30_query_performance_indexes.sql` (deux index sur `messages`) pour accélérer la liste des conversations.

### Options de notification d'une conversation (`conversation_settings.php`)

Appliquer `sql/2026-11-29_conversation_settings.sql` avant de déployer cet endpoint et les modifications de `FCMService.php`, `messages.php` et `group_chats.php`.

Authentification obligatoire :
- `GET /api/conversation_settings.php?scope=dm&targetId=<userId>` (ou `scope=group`, identifiant de groupe).
- `PUT /api/conversation_settings.php` avec `{ "scope": "dm", "targetId": "...", "duration": "1h" }`.
- Durées : `1h`, `6h`, `24h`, `forever`, `off` (réactivation).
- Réponse : `data.mutedUntil` en millisecondes Unix ; `0` = actif, `-1` = sans limite.
- La sourdine bloque les messages et réactions de cette conversation côté FCM et côté application.

`PUT /api/group_chats.php` accepte désormais `members` (liste de membres avec `userId`) en plus de `name`. Tous les membres peuvent renommer ; seul le créateur peut modifier les membres, en conservant sa propre participation et au moins deux membres. Les nouveaux membres doivent être ses amis. Le serveur reprend leurs noms/photos depuis les profils, pas depuis le corps de la requête.

### Authentification (`auth.php`)

#### Inscription
```
POST /api/auth.php?action=register
Body: {
  "email": "user@example.com",
  "password": "password123",
  "firstName": "John",
  "lastName": "Doe"
}
Response: {
  "success": true,
  "data": {
    "userId": "...",
    "verificationCode": "123456",
    "email": "user@example.com"
  }
}
```

#### Connexion
```
POST /api/auth.php?action=login
Body: {
  "email": "user@example.com",
  "password": "password123"
}
Response: {
  "success": true,
  "data": {
    "token": "eyJ...",
    "user": {...}
  }
}
```

#### Vérification du code
```
POST /api/auth.php?action=verify
Body: {
  "email": "user@example.com",
  "code": "123456"
}
```

#### Renvoyer le code
```
POST /api/auth.php?action=resend
Body: {
  "email": "user@example.com"
}
```

#### Obtenir le profil
```
GET /api/auth.php?action=profile
Headers: Authorization: Bearer <token>
```

#### Mettre à jour le profil
```
PUT /api/auth.php?action=profile
Headers: Authorization: Bearer <token>
Body: {
  "firstName": "John",
  "lastName": "Doe",
  "phone": "+33612345678",
  "dateOfBirth": "1990-01-01",
  "bio": "Ma bio",
  "photo": "data:image/..."
}
```

### Contacts (`contacts.php`)

Après application de `sql/2026-11-29_contact_birth_year.sql`, POST/PUT acceptent `birthYear` (1900 à l'année courante) et `birthYearEstimated` (booléen) en plus de `dateOfBirth` et `age`. Une date complète prend priorité et efface l'année partielle. Une année seule reste dans `birth_year`, jamais dans `date_of_birth`. Un âge seul produit une année estimée. Les réponses GET renvoient ces champs ; les âges affichés sont recalculés à partir de la date ou de l'année.

Les informations invalides sont rejetées avec HTTP 400. Pour effacer la naissance, envoyer les champs à `null` ou les omettre lors d'une mise à jour complète. Tests du normaliseur : `php api/tests/birth_information_test.php` depuis la racine du projet.

Toutes les requêtes nécessitent le header: `Authorization: Bearer <token>`

#### Récupérer tous les contacts
```
GET /api/contacts.php
```

#### Récupérer un contact
```
GET /api/contacts.php?id=contact_id
```

#### Créer un contact
```
POST /api/contacts.php
Body: {
  "firstName": "Jane",
  "lastName": "Smith",
  "email": "jane@example.com",
  "phone": "+33612345678",
  "dateOfBirth": "1992-05-15",
  "age": 31,
  "notes": "Notes...",
  "photo": "data:image/...",
  "groupIds": ["group_id_1"]
}
```

#### Mettre à jour un contact
```
PUT /api/contacts.php
Body: {
  "id": "contact_id",
  "firstName": "Jane",
  ...
}
```

#### Supprimer un contact
```
DELETE /api/contacts.php?id=contact_id
```

### Groupes (`groups.php`)

#### Récupérer tous les groupes
```
GET /api/groups.php
Headers: Authorization: Bearer <token>
```

#### Créer un groupe
```
POST /api/groups.php
Headers: Authorization: Bearer <token>
Body: {
  "name": "Famille",
  "type": "family",
  "description": "Mon groupe famille"
}
```

#### Mettre à jour un groupe
```
PUT /api/groups.php
Headers: Authorization: Bearer <token>
Body: {
  "id": "group_id",
  "name": "Famille élargie",
  "type": "family"
}
```

#### Supprimer un groupe
```
DELETE /api/groups.php?id=group_id
Headers: Authorization: Bearer <token>
```

### Relations (`relationships.php`)

#### Ajouter un enfant
```
POST /api/relationships.php?action=child
Headers: Authorization: Bearer <token>
Body: {
  "contactId": "contact_id",
  "firstName": "Emma",
  "lastName": "Smith",
  "dateOfBirth": "2020-03-10",
  "gender": "female"
}
```

#### Supprimer un enfant
```
DELETE /api/relationships.php?action=child&id=child_id
Headers: Authorization: Bearer <token>
```

#### Ajouter une relation
```
POST /api/relationships.php?action=relationship
Headers: Authorization: Bearer <token>
Body: {
  "contactId": "contact_id_1",
  "relatedContactId": "contact_id_2",
  "relationType": "spouse"
}
```

#### Supprimer une relation
```
DELETE /api/relationships.php?action=relationship&contactId=id1&relatedContactId=id2
Headers: Authorization: Bearer <token>
```

## Types disponibles

### Relation Types
- `spouse` - Conjoint(e)
- `child` - Enfant
- `parent` - Parent
- `sibling` - Frère/Sœur
- `friend` - Ami(e)
- `colleague` - Collègue
- `other` - Autre

### Group Types
- `family` - Famille
- `friends` - Amis
- `work` - Travail
- `other` - Autre

## Sécurité

- Tous les mots de passe sont hashés avec `password_hash()`
- Les tokens JWT ont une durée de validité de 30 jours
- Les requêtes CORS sont autorisées (à configurer selon vos besoins)
- Changez `JWT_SECRET` en production

## Test avec curl

```bash
# Register
curl -X POST http://localhost/Goodfriends/api/auth.php?action=register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@test.com","password":"password123","firstName":"Test","lastName":"User"}'

# Login
curl -X POST http://localhost/Goodfriends/api/auth.php?action=login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@test.com","password":"password123"}'
```
