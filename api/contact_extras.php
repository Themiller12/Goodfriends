<?php
// Validation et accès communs aux notes datées (contact_notes.php) et aux idées cadeaux (contact_gifts.php).

const CONTACT_NOTE_KINDS = ['note', 'move', 'job', 'family', 'health', 'other'];
const CONTACT_NOTE_MAX_LENGTH = 2000;
const CONTACT_GIFT_STATUSES = ['idea', 'offered'];

// Date 'AAAA-MM-JJ' (un suffixe ISO ou heure est toléré) ; null si absente. Lève InvalidArgumentException sinon.
function parseOptionalDate($value, string $label): ?string {
    if ($value === null || $value === '') return null;
    if (!is_string($value) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/', $value, $parts)
        || !checkdate((int)$parts[2], (int)$parts[3], (int)$parts[1])
        || (int)$parts[1] < 1900 || (int)$parts[1] > 2100) {
        throw new InvalidArgumentException($label . ' invalide');
    }
    return sprintf('%04d-%02d-%02d', (int)$parts[1], (int)$parts[2], (int)$parts[3]);
}

function requireText($value, string $label, int $max, bool $required): ?string {
    if ($value === null || (is_string($value) && trim($value) === '')) {
        if ($required) throw new InvalidArgumentException($label . ' requis');
        return null;
    }
    if (!is_string($value)) throw new InvalidArgumentException($label . ' invalide');
    $text = trim($value);
    if (mb_strlen($text) > $max) throw new InvalidArgumentException($label . ' trop long');
    return $text;
}

function normalizeContactNote(array $data): array {
    $kind = $data['kind'] ?? 'note';
    if (!is_string($kind) || !in_array($kind, CONTACT_NOTE_KINDS, true)) {
        throw new InvalidArgumentException('Type de note invalide');
    }
    $precision = $data['datePrecision'] ?? 'day';
    if (!is_string($precision) || !in_array($precision, ['day', 'month', 'year'], true)) {
        throw new InvalidArgumentException('Précision de date invalide');
    }
    $eventDate = parseOptionalDate($data['eventDate'] ?? null, 'Date');
    // Une date au mois ou à l'année est stockée au premier jour de la période
    if ($eventDate !== null && $precision === 'month') $eventDate = substr($eventDate, 0, 7) . '-01';
    if ($eventDate !== null && $precision === 'year') $eventDate = substr($eventDate, 0, 4) . '-01-01';
    return [
        'kind' => $kind,
        'content' => requireText($data['content'] ?? null, 'Texte', CONTACT_NOTE_MAX_LENGTH, true),
        'eventDate' => $eventDate,
        'datePrecision' => $eventDate === null ? 'day' : $precision,
        'remindOn' => parseOptionalDate($data['remindOn'] ?? null, 'Date de rappel'),
    ];
}

function normalizeContactGift(array $data): array {
    $status = $data['status'] ?? 'idea';
    if (!is_string($status) || !in_array($status, CONTACT_GIFT_STATUSES, true)) {
        throw new InvalidArgumentException('Statut du cadeau invalide');
    }
    $budget = $data['budget'] ?? null;
    if ($budget === '') $budget = null;
    if ($budget !== null) {
        if (!is_numeric($budget) || (float)$budget < 0 || (float)$budget > 99999999.99) {
            throw new InvalidArgumentException('Budget invalide');
        }
        $budget = round((float)$budget, 2);
    }
    $offeredOn = $status === 'offered' ? parseOptionalDate($data['offeredOn'] ?? null, "Date d'offre") : null;
    return [
        'title' => requireText($data['title'] ?? null, 'Cadeau', 200, true),
        'status' => $status,
        'budget' => $budget,
        'occasion' => requireText($data['occasion'] ?? null, 'Occasion', 100, false),
        'offeredOn' => $offeredOn,
        'notes' => requireText($data['notes'] ?? null, 'Notes', 1000, false),
    ];
}

// Identifiant fourni par l'application (création hors ligne) : caractères sûrs uniquement
function normalizeClientId($value): ?string {
    if ($value === null || $value === '') return null;
    if (!is_string($value) || !preg_match('/^[A-Za-z0-9_-]{8,50}$/', $value)) {
        throw new InvalidArgumentException('Identifiant invalide');
    }
    return $value;
}

// Rythme de contact souhaité : null = rythme par défaut de l'application, 0 = aucun rappel, sinon un nombre de jours.
// `provided` indique si le champ était dans la requête (un ancien client qui ne l'envoie pas ne doit pas l'effacer).
function normalizeContactFrequency(array $data): array {
    if (!array_key_exists('contactFrequencyDays', $data)) return ['provided' => 0, 'value' => null];
    $days = $data['contactFrequencyDays'];
    if ($days === null) return ['provided' => 1, 'value' => null];
    if (!(is_int($days) || (is_string($days) && ctype_digit($days))) || (int)$days < 0 || (int)$days > 3650) {
        throw new InvalidArgumentException('Rythme de contact invalide');
    }
    return ['provided' => 1, 'value' => (int)$days];
}

function contactBelongsToUser(PDO $db, string $contactId, string $userId): bool {
    $stmt = $db->prepare('SELECT 1 FROM contacts WHERE id = ? AND user_id = ?');
    $stmt->execute([$contactId, $userId]);
    return (bool)$stmt->fetchColumn();
}
