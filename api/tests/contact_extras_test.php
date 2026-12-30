<?php
require_once __DIR__ . '/../contact_extras.php';

function expectInvalid(callable $call, string $label): void {
    try {
        $call();
    } catch (InvalidArgumentException $e) {
        return;
    }
    throw new RuntimeException("Entrée invalide acceptée : $label");
}

// Notes : une date au mois ou à l'année est ramenée au premier jour de la période
$note = normalizeContactNote(['content' => '  Déménage à Lyon  ', 'kind' => 'move', 'eventDate' => '2026-03-17', 'datePrecision' => 'month']);
if ($note['content'] !== 'Déménage à Lyon' || $note['eventDate'] !== '2026-03-01' || $note['datePrecision'] !== 'month') {
    throw new RuntimeException('Normalisation de note incorrecte : ' . json_encode($note));
}
$year = normalizeContactNote(['content' => 'Mariage', 'eventDate' => '2024-06-15T10:00:00Z', 'datePrecision' => 'year', 'remindOn' => '2027-06-01']);
if ($year['eventDate'] !== '2024-01-01' || $year['remindOn'] !== '2027-06-01' || $year['kind'] !== 'note') {
    throw new RuntimeException('Normalisation de note à l\'année incorrecte : ' . json_encode($year));
}
$undated = normalizeContactNote(['content' => 'Allergique aux noix', 'kind' => 'health', 'datePrecision' => 'year']);
if ($undated['eventDate'] !== null || $undated['datePrecision'] !== 'day') {
    throw new RuntimeException('Une note sans date ne doit pas garder de précision');
}
foreach ([
    'texte vide' => ['content' => '   '],
    'texte absent' => [],
    'texte trop long' => ['content' => str_repeat('a', CONTACT_NOTE_MAX_LENGTH + 1)],
    'type inconnu' => ['content' => 'x', 'kind' => 'autre'],
    'précision inconnue' => ['content' => 'x', 'eventDate' => '2026-01-01', 'datePrecision' => 'hour'],
    'date impossible' => ['content' => 'x', 'eventDate' => '2026-02-30'],
    'date hors bornes' => ['content' => 'x', 'eventDate' => '1800-01-01'],
    'rappel invalide' => ['content' => 'x', 'remindOn' => 'demain'],
    'texte non chaîne' => ['content' => ['a']],
] as $label => $input) {
    expectInvalid(fn() => normalizeContactNote($input), $label);
}

// Cadeaux
$gift = normalizeContactGift(['title' => 'Livre de cuisine', 'status' => 'offered', 'budget' => '25.456', 'occasion' => 'Noël', 'offeredOn' => '2025-12-25']);
if ($gift['budget'] !== 25.46 || $gift['offeredOn'] !== '2025-12-25' || $gift['occasion'] !== 'Noël') {
    throw new RuntimeException('Normalisation de cadeau incorrecte : ' . json_encode($gift));
}
$idea = normalizeContactGift(['title' => 'Écharpe', 'offeredOn' => '2025-12-25', 'budget' => '']);
if ($idea['status'] !== 'idea' || $idea['offeredOn'] !== null || $idea['budget'] !== null) {
    throw new RuntimeException('Une idée ne doit pas avoir de date d\'offre : ' . json_encode($idea));
}
foreach ([
    'titre absent' => [],
    'statut inconnu' => ['title' => 'x', 'status' => 'bought'],
    'budget négatif' => ['title' => 'x', 'budget' => -1],
    'budget texte' => ['title' => 'x', 'budget' => 'beaucoup'],
    'date d\'offre invalide' => ['title' => 'x', 'status' => 'offered', 'offeredOn' => '2025-13-01'],
] as $label => $input) {
    expectInvalid(fn() => normalizeContactGift($input), $label);
}

// Identifiants fournis par l'application
if (normalizeClientId(null) !== null || normalizeClientId('note_17000000_ab') !== 'note_17000000_ab') {
    throw new RuntimeException('Identifiant valide refusé');
}
foreach (['court', 'avec espace 123', "../etc/passwd", str_repeat('a', 51)] as $id) {
    expectInvalid(fn() => normalizeClientId($id), "identifiant $id");
}

// Rythme de contact : un champ absent ne doit pas effacer la valeur existante
if (normalizeContactFrequency([]) !== ['provided' => 0, 'value' => null]
    || normalizeContactFrequency(['contactFrequencyDays' => null]) !== ['provided' => 1, 'value' => null]
    || normalizeContactFrequency(['contactFrequencyDays' => 0]) !== ['provided' => 1, 'value' => 0]
    || normalizeContactFrequency(['contactFrequencyDays' => '14']) !== ['provided' => 1, 'value' => 14]) {
    throw new RuntimeException('Normalisation du rythme de contact incorrecte');
}
foreach ([-1, 3651, 'abc', 1.5, [1]] as $days) {
    expectInvalid(fn() => normalizeContactFrequency(['contactFrequencyDays' => $days]), 'rythme ' . json_encode($days));
}

echo "Contact notes, gifts and frequency tests passed\n";
