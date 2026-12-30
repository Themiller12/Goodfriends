<?php
// Liaison d'un ami GoodFriends à un contact : un contact déjà créé est relié (jamais dupliqué) et ses informations
// ne sont pas modifiées ; les informations manquantes du profil sont proposées à l'utilisateur (contact_link_proposals).

function normalizePhoneDigits($phone): string {
    return preg_replace('/\D+/', '', (string)$phone);
}

// +33 6 12 34 56 78 et 06 12 34 56 78 désignent le même numéro : on compare les 9 derniers chiffres
function phonesMatch($a, $b): bool {
    $first = normalizePhoneDigits($a);
    $second = normalizePhoneDigits($b);
    if (strlen($first) < 9 || strlen($second) < 9) return false;
    return substr($first, -9) === substr($second, -9);
}

function isBlank($value): bool {
    return $value === null || trim((string)$value) === '';
}

// Contact existant de $ownerId correspondant à l'ami : même compte GoodFriends, sinon même e-mail, sinon même téléphone.
// Un contact déjà relié à un autre compte n'est jamais retenu.
function findFriendContact(PDO $db, string $ownerId, string $friendId, array $friendInfo): ?string {
    $stmt = $db->prepare('SELECT id, email, phone, goodfriends_user_id FROM contacts WHERE user_id = ?');
    $stmt->execute([$ownerId]);
    $contacts = $stmt->fetchAll(PDO::FETCH_ASSOC);

    foreach ($contacts as $contact) {
        if ($contact['goodfriends_user_id'] === $friendId) return $contact['id'];
    }
    $email = strtolower(trim((string)($friendInfo['email'] ?? '')));
    if ($email !== '') {
        foreach ($contacts as $contact) {
            if (isBlank($contact['goodfriends_user_id']) && strtolower(trim((string)$contact['email'])) === $email) return $contact['id'];
        }
    }
    if (!isBlank($friendInfo['phone'] ?? null)) {
        foreach ($contacts as $contact) {
            if (isBlank($contact['goodfriends_user_id']) && phonesMatch($contact['phone'], $friendInfo['phone'])) return $contact['id'];
        }
    }
    return null;
}

// Un contact peut être choisi par l'utilisateur s'il lui appartient et n'est pas relié à un autre compte
function isLinkableContact(PDO $db, string $ownerId, string $contactId, string $friendId): bool {
    $stmt = $db->prepare('SELECT goodfriends_user_id FROM contacts WHERE id = ? AND user_id = ?');
    $stmt->execute([$contactId, $ownerId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row !== false && (isBlank($row['goodfriends_user_id']) || $row['goodfriends_user_id'] === $friendId);
}

// Champs du profil de l'ami absents du contact : e-mail, téléphone, date de naissance, photo
function missingProfileFields(array $contact, array $friendInfo): array {
    $missing = [];
    if (isBlank($contact['email'] ?? null) && !isBlank($friendInfo['email'] ?? null)) $missing[] = 'email';
    if (isBlank($contact['phone'] ?? null) && !isBlank($friendInfo['phone'] ?? null)) $missing[] = 'phone';
    if (isBlank($contact['date_of_birth'] ?? null) && !isBlank($friendInfo['date_of_birth'] ?? null)) $missing[] = 'dateOfBirth';
    if (isBlank($contact['photo'] ?? null) && !isBlank($friendInfo['photo'] ?? null)) $missing[] = 'photo';
    return $missing;
}

/**
 * Relie l'ami au contact de $ownerId (contact choisi, sinon contact reconnu, sinon nouveau contact).
 *
 * @return array ['contactId' => string, 'created' => bool]
 */
function linkFriendContact(PDO $db, string $ownerId, string $friendId, array $friendInfo, ?string $chosenContactId = null, bool $createNew = false): array {
    $targetId = null;
    if ($chosenContactId !== null && $chosenContactId !== '' && isLinkableContact($db, $ownerId, $chosenContactId, $friendId)) {
        $targetId = $chosenContactId;
    } elseif (!$createNew) {
        $targetId = findFriendContact($db, $ownerId, $friendId, $friendInfo);
    }

    if ($targetId !== null) {
        $db->prepare('UPDATE contacts SET is_goodfriends_user = 1, goodfriends_user_id = ?, updated_at = NOW() WHERE id = ? AND user_id = ?')
            ->execute([$friendId, $targetId, $ownerId]);
        $stmt = $db->prepare('SELECT email, phone, date_of_birth, photo FROM contacts WHERE id = ?');
        $stmt->execute([$targetId]);
        $contact = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($contact && missingProfileFields($contact, $friendInfo)) {
            $db->prepare('INSERT INTO contact_link_proposals (contact_id, user_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE created_at = NOW()')
                ->execute([$targetId, $ownerId]);
        }
        return ['contactId' => $targetId, 'created' => false];
    }

    $contactId = generateId();
    $firstName = !isBlank($friendInfo['first_name'] ?? null) ? $friendInfo['first_name'] : 'Prénom';
    $lastName = !isBlank($friendInfo['last_name'] ?? null) ? $friendInfo['last_name'] : 'Non renseigné';
    $db->prepare(
        'INSERT INTO contacts (id, user_id, first_name, last_name, email, phone, date_of_birth, photo, notes, is_goodfriends_user, goodfriends_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)'
    )->execute([
        $contactId, $ownerId, $firstName, $lastName, $friendInfo['email'] ?? null, $friendInfo['phone'] ?? null,
        $friendInfo['date_of_birth'] ?? null, $friendInfo['photo'] ?? null, $friendInfo['notes'] ?? null, $friendId,
    ]);
    return ['contactId' => $contactId, 'created' => true];
}

// Propositions de complétion en attente : seuls les champs encore vides du contact et renseignés dans le profil de l'ami
function listLinkProposals(PDO $db, string $userId): array {
    $stmt = $db->prepare(
        "SELECT p.contact_id, c.first_name, c.last_name, c.email, c.phone, c.date_of_birth,
                (c.photo IS NULL OR c.photo = '') AS no_photo,
                u.email AS gf_email, pr.phone AS gf_phone, pr.date_of_birth AS gf_dob,
                (pr.photo IS NOT NULL AND pr.photo <> '') AS gf_has_photo
         FROM contact_link_proposals p
         JOIN contacts c ON c.id = p.contact_id AND c.user_id = p.user_id
         JOIN users u ON u.id = c.goodfriends_user_id
         LEFT JOIN user_profiles pr ON pr.user_id = u.id
         WHERE p.user_id = ?
         ORDER BY p.created_at"
    );
    $stmt->execute([$userId]);
    $proposals = [];
    $obsolete = [];
    foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $fields = [];
        if (isBlank($row['email']) && !isBlank($row['gf_email'])) $fields[] = ['field' => 'email', 'value' => $row['gf_email']];
        if (isBlank($row['phone']) && !isBlank($row['gf_phone'])) $fields[] = ['field' => 'phone', 'value' => $row['gf_phone']];
        if (isBlank($row['date_of_birth']) && !isBlank($row['gf_dob'])) $fields[] = ['field' => 'dateOfBirth', 'value' => $row['gf_dob']];
        if ((int)$row['no_photo'] === 1 && (int)$row['gf_has_photo'] === 1) $fields[] = ['field' => 'photo', 'value' => null];
        if (!$fields) {
            $obsolete[] = $row['contact_id'];
            continue;
        }
        $proposals[] = [
            'contactId' => $row['contact_id'],
            'firstName' => $row['first_name'],
            'lastName' => $row['last_name'],
            'fields' => $fields,
        ];
    }
    foreach ($obsolete as $contactId) {
        $db->prepare('DELETE FROM contact_link_proposals WHERE contact_id = ? AND user_id = ?')->execute([$contactId, $userId]);
    }
    return $proposals;
}

// Applique les champs acceptés (jamais sur un champ déjà rempli) puis clôt la proposition
function applyLinkProposal(PDO $db, string $userId, string $contactId, array $fields): array {
    $allowed = ['email', 'phone', 'dateOfBirth', 'photo'];
    $fields = array_values(array_intersect($allowed, array_map('strval', $fields)));
    $stmt = $db->prepare(
        'SELECT c.email, c.phone, c.date_of_birth, c.photo, u.email AS gf_email, pr.phone AS gf_phone, pr.date_of_birth AS gf_dob, pr.photo AS gf_photo
         FROM contacts c
         JOIN users u ON u.id = c.goodfriends_user_id
         LEFT JOIN user_profiles pr ON pr.user_id = u.id
         WHERE c.id = ? AND c.user_id = ?'
    );
    $stmt->execute([$contactId, $userId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) return [];

    $applied = [];
    if (in_array('email', $fields, true) && isBlank($row['email']) && !isBlank($row['gf_email'])) {
        $db->prepare('UPDATE contacts SET email = ? WHERE id = ?')->execute([$row['gf_email'], $contactId]);
        $applied[] = 'email';
    }
    if (in_array('phone', $fields, true) && isBlank($row['phone']) && !isBlank($row['gf_phone'])) {
        $db->prepare('UPDATE contacts SET phone = ? WHERE id = ?')->execute([$row['gf_phone'], $contactId]);
        $applied[] = 'phone';
    }
    if (in_array('dateOfBirth', $fields, true) && isBlank($row['date_of_birth']) && !isBlank($row['gf_dob'])) {
        $db->prepare(
            'UPDATE contacts SET date_of_birth = ?, birth_year = NULL, birth_year_estimated = 0, age = TIMESTAMPDIFF(YEAR, ?, CURDATE()) WHERE id = ?'
        )->execute([$row['gf_dob'], $row['gf_dob'], $contactId]);
        $applied[] = 'dateOfBirth';
    }
    if (in_array('photo', $fields, true) && isBlank($row['photo']) && !isBlank($row['gf_photo'])) {
        $db->prepare('UPDATE contacts SET photo = ? WHERE id = ?')->execute([$row['gf_photo'], $contactId]);
        $applied[] = 'photo';
    }
    if ($applied) {
        $db->prepare('UPDATE contacts SET updated_at = NOW() WHERE id = ?')->execute([$contactId]);
    }
    $db->prepare('DELETE FROM contact_link_proposals WHERE contact_id = ? AND user_id = ?')->execute([$contactId, $userId]);
    return $applied;
}
