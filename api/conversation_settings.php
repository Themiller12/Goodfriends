<?php
require_once 'config.php';

$userId = verifyToken();
$db = (new Database())->getConnection();
$method = $_SERVER['REQUEST_METHOD'];
$data = $method === 'GET' ? $_GET : json_decode(file_get_contents('php://input'), true);
if (!in_array($method, ['GET', 'PUT'], true)) {
    sendResponse(false, 'Méthode non autorisée', null, 405);
}
if (!is_array($data)) sendResponse(false, 'Paramètres invalides', null, 400);
$scope = $data['scope'] ?? '';
$targetId = $data['targetId'] ?? '';
if (!in_array($scope, ['dm', 'group'], true) || !is_string($targetId) || $targetId === '' || strlen($targetId) > 50) {
    sendResponse(false, 'Conversation invalide', null, 400);
}

try {
    $check = $scope === 'group'
        ? $db->prepare('SELECT 1 FROM group_chat_members WHERE group_id = :target AND user_id = :uid')
        : $db->prepare('SELECT 1 FROM users WHERE id = :target AND id <> :uid');
    $check->execute([':target' => $targetId, ':uid' => $userId]);
    if (!$check->fetchColumn()) sendResponse(false, 'Conversation inaccessible', null, 403);

    $params = [':uid' => $userId, ':scope' => $scope, ':target' => $targetId];
    if ($method === 'PUT') {
        $durations = ['off' => 0, '1h' => 3600000, '6h' => 21600000, '24h' => 86400000, 'forever' => -1];
        $duration = $data['duration'] ?? '';
        if (!is_string($duration) || !array_key_exists($duration, $durations)) {
            sendResponse(false, 'Durée invalide', null, 400);
        }
        $until = $durations[$duration];
        if ($until > 0) $until += (int)floor(microtime(true) * 1000);
        $stmt = $db->prepare(
            'INSERT INTO conversation_settings (user_id, scope, target_id, muted_until)
             VALUES (:uid, :scope, :target, :until)
             ON DUPLICATE KEY UPDATE muted_until = VALUES(muted_until)'
        );
        $stmt->execute($params + [':until' => $until]);
    } else {
        $stmt = $db->prepare('SELECT muted_until FROM conversation_settings WHERE user_id = :uid AND scope = :scope AND target_id = :target');
        $stmt->execute($params);
        $until = (int)($stmt->fetchColumn() ?: 0);
    }
    sendResponse(true, 'Préférences enregistrées', ['mutedUntil' => $until]);
} catch (Exception $e) {
    sendServerError($e);
}
