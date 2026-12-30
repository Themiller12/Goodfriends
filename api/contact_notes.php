<?php
require_once 'config.php';
require_once 'contact_extras.php';

$userId = verifyToken();
$db = (new Database())->getConnection();
$method = $_SERVER['REQUEST_METHOD'];
$data = in_array($method, ['GET', 'DELETE'], true) ? $_GET : json_decode(file_get_contents('php://input'), true);
if (!is_array($data)) sendResponse(false, 'Paramètres invalides', null, 400);

function mapContactNote(array $row): array {
    return [
        'id' => $row['id'],
        'contactId' => $row['contact_id'],
        'kind' => $row['kind'],
        'content' => $row['content'],
        'eventDate' => $row['event_date'],
        'datePrecision' => $row['date_precision'],
        'remindOn' => $row['remind_on'],
        'createdAt' => $row['created_at'],
        'updatedAt' => $row['updated_at'],
    ];
}

function fetchContactNote(PDO $db, string $noteId, string $userId): ?array {
    $stmt = $db->prepare(
        'SELECT n.* FROM contact_notes n JOIN contacts c ON c.id = n.contact_id WHERE n.id = ? AND c.user_id = ?'
    );
    $stmt->execute([$noteId, $userId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

try {
    switch ($method) {
        // Toutes les notes de l'utilisateur, ou celles d'un contact (?contactId=)
        case 'GET':
            $sql = 'SELECT n.* FROM contact_notes n JOIN contacts c ON c.id = n.contact_id WHERE c.user_id = ?';
            $params = [$userId];
            if (isset($data['contactId']) && $data['contactId'] !== '') {
                $sql .= ' AND n.contact_id = ?';
                $params[] = (string)$data['contactId'];
            }
            $sql .= ' ORDER BY COALESCE(n.event_date, DATE(n.created_at)) DESC, n.created_at DESC';
            $stmt = $db->prepare($sql);
            $stmt->execute($params);
            sendResponse(true, 'Notes récupérées', array_map('mapContactNote', $stmt->fetchAll(PDO::FETCH_ASSOC)));
            break;

        // Création (idempotente si l'identifiant fourni existe déjà pour cet utilisateur)
        case 'POST':
            $contactId = isset($data['contactId']) && is_string($data['contactId']) ? $data['contactId'] : '';
            if ($contactId === '' || !contactBelongsToUser($db, $contactId, $userId)) {
                sendResponse(false, 'Contact non trouvé', null, 404);
            }
            try {
                $note = normalizeContactNote($data);
                $noteId = normalizeClientId($data['id'] ?? null) ?? generateId();
            } catch (InvalidArgumentException $e) {
                sendResponse(false, $e->getMessage(), null, 400);
            }
            $existing = fetchContactNote($db, $noteId, $userId);
            if ($existing === null) {
                $check = $db->prepare('SELECT 1 FROM contact_notes WHERE id = ?');
                $check->execute([$noteId]);
                if ($check->fetchColumn()) sendResponse(false, 'Identifiant déjà utilisé', null, 409);
                $stmt = $db->prepare(
                    'INSERT INTO contact_notes (id, contact_id, kind, content, event_date, date_precision, remind_on)
                     VALUES (?, ?, ?, ?, ?, ?, ?)'
                );
                $stmt->execute([$noteId, $contactId, $note['kind'], $note['content'], $note['eventDate'], $note['datePrecision'], $note['remindOn']]);
            } else {
                $stmt = $db->prepare(
                    'UPDATE contact_notes SET kind = ?, content = ?, event_date = ?, date_precision = ?, remind_on = ? WHERE id = ?'
                );
                $stmt->execute([$note['kind'], $note['content'], $note['eventDate'], $note['datePrecision'], $note['remindOn'], $noteId]);
            }
            sendResponse(true, 'Note enregistrée', mapContactNote(fetchContactNote($db, $noteId, $userId)), $existing === null ? 201 : 200);
            break;

        case 'PUT':
            $noteId = isset($data['id']) && is_string($data['id']) ? $data['id'] : '';
            if ($noteId === '' || fetchContactNote($db, $noteId, $userId) === null) {
                sendResponse(false, 'Note non trouvée', null, 404);
            }
            try {
                $note = normalizeContactNote($data);
            } catch (InvalidArgumentException $e) {
                sendResponse(false, $e->getMessage(), null, 400);
            }
            $stmt = $db->prepare(
                'UPDATE contact_notes SET kind = ?, content = ?, event_date = ?, date_precision = ?, remind_on = ? WHERE id = ?'
            );
            $stmt->execute([$note['kind'], $note['content'], $note['eventDate'], $note['datePrecision'], $note['remindOn'], $noteId]);
            sendResponse(true, 'Note modifiée', mapContactNote(fetchContactNote($db, $noteId, $userId)));
            break;

        case 'DELETE':
            $noteId = isset($data['id']) && is_string($data['id']) ? $data['id'] : '';
            if ($noteId === '' || fetchContactNote($db, $noteId, $userId) === null) {
                sendResponse(false, 'Note non trouvée', null, 404);
            }
            $db->prepare('DELETE FROM contact_notes WHERE id = ?')->execute([$noteId]);
            sendResponse(true, 'Note supprimée');
            break;

        default:
            sendResponse(false, 'Méthode non autorisée', null, 405);
    }
} catch (Exception $e) {
    sendServerError($e);
}
