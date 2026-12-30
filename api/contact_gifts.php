<?php
require_once 'config.php';
require_once 'contact_extras.php';

$userId = verifyToken();
$db = (new Database())->getConnection();
$method = $_SERVER['REQUEST_METHOD'];
$data = in_array($method, ['GET', 'DELETE'], true) ? $_GET : json_decode(file_get_contents('php://input'), true);
if (!is_array($data)) sendResponse(false, 'Paramètres invalides', null, 400);

function mapContactGift(array $row): array {
    return [
        'id' => $row['id'],
        'contactId' => $row['contact_id'],
        'title' => $row['title'],
        'status' => $row['status'],
        'budget' => $row['budget'] !== null ? (float)$row['budget'] : null,
        'occasion' => $row['occasion'],
        'offeredOn' => $row['offered_on'],
        'notes' => $row['notes'],
        'createdAt' => $row['created_at'],
        'updatedAt' => $row['updated_at'],
    ];
}

function fetchContactGift(PDO $db, string $giftId, string $userId): ?array {
    $stmt = $db->prepare(
        'SELECT g.* FROM contact_gifts g JOIN contacts c ON c.id = g.contact_id WHERE g.id = ? AND c.user_id = ?'
    );
    $stmt->execute([$giftId, $userId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

function giftValues(array $gift): array {
    return [$gift['title'], $gift['status'], $gift['budget'], $gift['occasion'], $gift['offeredOn'], $gift['notes']];
}

try {
    switch ($method) {
        // Tous les cadeaux de l'utilisateur, ou ceux d'un contact (?contactId=)
        case 'GET':
            $sql = 'SELECT g.* FROM contact_gifts g JOIN contacts c ON c.id = g.contact_id WHERE c.user_id = ?';
            $params = [$userId];
            if (isset($data['contactId']) && $data['contactId'] !== '') {
                $sql .= ' AND g.contact_id = ?';
                $params[] = (string)$data['contactId'];
            }
            // Idées d'abord, puis cadeaux offerts du plus récent au plus ancien
            $sql .= " ORDER BY g.status = 'offered', g.offered_on DESC, g.created_at DESC";
            $stmt = $db->prepare($sql);
            $stmt->execute($params);
            sendResponse(true, 'Cadeaux récupérés', array_map('mapContactGift', $stmt->fetchAll(PDO::FETCH_ASSOC)));
            break;

        // Création (idempotente si l'identifiant fourni existe déjà pour cet utilisateur)
        case 'POST':
            $contactId = isset($data['contactId']) && is_string($data['contactId']) ? $data['contactId'] : '';
            if ($contactId === '' || !contactBelongsToUser($db, $contactId, $userId)) {
                sendResponse(false, 'Contact non trouvé', null, 404);
            }
            try {
                $gift = normalizeContactGift($data);
                $giftId = normalizeClientId($data['id'] ?? null) ?? generateId();
            } catch (InvalidArgumentException $e) {
                sendResponse(false, $e->getMessage(), null, 400);
            }
            $existing = fetchContactGift($db, $giftId, $userId);
            if ($existing === null) {
                $check = $db->prepare('SELECT 1 FROM contact_gifts WHERE id = ?');
                $check->execute([$giftId]);
                if ($check->fetchColumn()) sendResponse(false, 'Identifiant déjà utilisé', null, 409);
                $stmt = $db->prepare(
                    'INSERT INTO contact_gifts (id, contact_id, title, status, budget, occasion, offered_on, notes)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
                );
                $stmt->execute(array_merge([$giftId, $contactId], giftValues($gift)));
            } else {
                $stmt = $db->prepare(
                    'UPDATE contact_gifts SET title = ?, status = ?, budget = ?, occasion = ?, offered_on = ?, notes = ? WHERE id = ?'
                );
                $stmt->execute(array_merge(giftValues($gift), [$giftId]));
            }
            sendResponse(true, 'Cadeau enregistré', mapContactGift(fetchContactGift($db, $giftId, $userId)), $existing === null ? 201 : 200);
            break;

        case 'PUT':
            $giftId = isset($data['id']) && is_string($data['id']) ? $data['id'] : '';
            if ($giftId === '' || fetchContactGift($db, $giftId, $userId) === null) {
                sendResponse(false, 'Cadeau non trouvé', null, 404);
            }
            try {
                $gift = normalizeContactGift($data);
            } catch (InvalidArgumentException $e) {
                sendResponse(false, $e->getMessage(), null, 400);
            }
            $stmt = $db->prepare(
                'UPDATE contact_gifts SET title = ?, status = ?, budget = ?, occasion = ?, offered_on = ?, notes = ? WHERE id = ?'
            );
            $stmt->execute(array_merge(giftValues($gift), [$giftId]));
            sendResponse(true, 'Cadeau modifié', mapContactGift(fetchContactGift($db, $giftId, $userId)));
            break;

        case 'DELETE':
            $giftId = isset($data['id']) && is_string($data['id']) ? $data['id'] : '';
            if ($giftId === '' || fetchContactGift($db, $giftId, $userId) === null) {
                sendResponse(false, 'Cadeau non trouvé', null, 404);
            }
            $db->prepare('DELETE FROM contact_gifts WHERE id = ?')->execute([$giftId]);
            sendResponse(true, 'Cadeau supprimé');
            break;

        default:
            sendResponse(false, 'Méthode non autorisée', null, 405);
    }
} catch (Exception $e) {
    sendServerError($e);
}
