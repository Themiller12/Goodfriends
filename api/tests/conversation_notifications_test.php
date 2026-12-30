<?php
require_once __DIR__ . '/../FCMService.php';

class NotificationTestStatement {
    private $db;
    private $sql;
    private $params = [];
    public function __construct($db, $sql) { $this->db = $db; $this->sql = $sql; }
    public function bindParam($key, &$value) { $this->params[$key] = $value; }
    public function execute($params = null) { if ($params !== null) $this->params = $params; }
    public function fetch($mode) { return ['notify_messages' => $this->db->enabled]; }
    public function fetchColumn() {
        return $this->db->mutes[$this->params[':uid'] . ':' . $this->params[':scope'] . ':' . $this->params[':target']] ?? false;
    }
}

class NotificationTestDb {
    public $enabled = 1;
    public $mutes = [];
    public function prepare($sql) { return new NotificationTestStatement($this, $sql); }
}

$service = (new ReflectionClass(FCMService::class))->newInstanceWithoutConstructor();
$db = new NotificationTestDb();
$now = (int)floor(microtime(true) * 1000);
$cases = [
    [0, true],
    [-1, false],
    [$now - 1, true],
    [$now + 3600000, false],
    [$now + 21600000, false],
    [$now + 86400000, false],
];
foreach ($cases as [$until, $expected]) {
    $db->mutes['alice:dm:bob'] = $until;
    if ($service->isMessageNotificationEnabled($db, 'alice', 'dm', 'bob') !== $expected) {
        throw new RuntimeException('Incorrect mute expiry handling');
    }
    if (!$service->isMessageNotificationEnabled($db, 'alice', 'group', 'bob')
        || !$service->isMessageNotificationEnabled($db, 'other', 'dm', 'bob')) {
        throw new RuntimeException('Mute leaked to another conversation or account');
    }
}
$db->enabled = 0;
if ($service->isMessageNotificationEnabled($db, 'alice', 'group', 'bob')) {
    throw new RuntimeException('Global notification setting was bypassed');
}
echo "Conversation notification tests passed\n";
