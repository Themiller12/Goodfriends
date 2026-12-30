<?php
require_once __DIR__ . '/../birth_information.php';
$today = new DateTimeImmutable('2026-11-29');

function checkBirth(array $input, array $expected): void {
    global $today;
    $actual = normalizeContactBirthInformation($input, $today);
    if ($actual !== $expected) throw new RuntimeException('Incorrect birth information normalization: ' . json_encode($actual));
}

checkBirth(['birthYear' => 1990], ['dateOfBirth' => null, 'birthYear' => 1990, 'birthYearEstimated' => false, 'age' => 36]);
checkBirth(['age' => 0], ['dateOfBirth' => null, 'birthYear' => 2026, 'birthYearEstimated' => true, 'age' => 0]);
checkBirth(['age' => 36], ['dateOfBirth' => null, 'birthYear' => 1990, 'birthYearEstimated' => true, 'age' => 36]);
checkBirth(['dateOfBirth' => '1990-11-30', 'birthYear' => 2000], ['dateOfBirth' => '1990-11-30', 'birthYear' => null, 'birthYearEstimated' => false, 'age' => 35]);
checkBirth([], ['dateOfBirth' => null, 'birthYear' => null, 'birthYearEstimated' => false, 'age' => null]);
foreach ([['birthYear' => 2027], ['birthYear' => 1899], ['birthYear' => 'abc'], ['age' => -1], ['age' => 127], ['dateOfBirth' => '2026-02-30'], ['dateOfBirth' => '2027-01-01']] as $input) {
    try {
        normalizeContactBirthInformation($input, $today);
    } catch (InvalidArgumentException $e) {
        continue;
    }
    throw new RuntimeException('Invalid birth information was accepted');
}
$children = normalizeChildrenBirthInformation(['children' => [
    ['id' => 'year', 'firstName' => 'Year', 'birthYear' => 2018, 'notes' => 'Keep'],
    ['id' => 'age', 'firstName' => 'Age', 'age' => 0],
    ['id' => 'date', 'firstName' => 'Date', 'dateOfBirth' => '2018-06-15', 'birthYear' => 2020],
]], $today);
if ($children[0]['dateOfBirth'] !== null || $children[0]['birthYear'] !== 2018 || $children[0]['notes'] !== 'Keep'
    || $children[1]['birthYear'] !== 2026 || !$children[1]['birthYearEstimated']
    || $children[2]['dateOfBirth'] !== '2018-06-15' || $children[2]['birthYear'] !== null) {
    throw new RuntimeException('Incorrect child birth information normalization');
}
foreach ([['children' => 'invalid'], ['children' => ['invalid']], ['children' => [['dateOfBirth' => '2018-02-30']]], ['children' => [['birthYear' => 2027]]]] as $input) {
    try {
        normalizeChildrenBirthInformation($input, $today);
    } catch (InvalidArgumentException $e) {
        continue;
    }
    throw new RuntimeException('Invalid child birth information was accepted');
}
echo "Contact and child birth information tests passed\n";
