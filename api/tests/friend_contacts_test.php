<?php
require_once __DIR__ . '/../friend_contacts.php';

function expectTrue($condition, string $label): void {
    if (!$condition) throw new RuntimeException("Échec : $label");
}

// Numéros : même numéro écrit de plusieurs façons, jamais de rapprochement sur un numéro trop court ou différent
expectTrue(phonesMatch('+33 6 12 34 56 78', '06 12 34 56 78'), '+33 et 0 initial');
expectTrue(phonesMatch('06.12.34.56.78', '0033612345678'), 'points et préfixe 0033');
expectTrue(!phonesMatch('06 12 34 56 78', '06 12 34 56 79'), 'derniers chiffres différents');
expectTrue(!phonesMatch('12345', '12345'), 'numéro trop court');
expectTrue(!phonesMatch(null, '0612345678'), 'numéro absent');

// Champs du profil absents du contact
$friend = ['email' => 'a@x.test', 'phone' => '0612345678', 'date_of_birth' => '1990-01-01', 'photo' => 'P'];
expectTrue(missingProfileFields(['email' => '', 'phone' => null, 'date_of_birth' => null, 'photo' => ''], $friend) === ['email', 'phone', 'dateOfBirth', 'photo'], 'tout manque');
expectTrue(missingProfileFields(['email' => 'mien@x.test', 'phone' => '0600000000', 'date_of_birth' => '1980-02-02', 'photo' => 'Q'], $friend) === [], 'rien ne manque');
expectTrue(missingProfileFields(['email' => 'mien@x.test', 'phone' => null], ['email' => 'a@x.test', 'phone' => '']) === [], 'profil vide');

echo "Friend contact linking tests passed\n";
