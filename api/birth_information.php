<?php

function normalizeContactBirthInformation(array $data, ?DateTimeImmutable $today = null): array {
    $today = ($today ?? new DateTimeImmutable('today'))->setTime(0, 0);
    $currentYear = (int)$today->format('Y');
    $empty = ['dateOfBirth' => null, 'birthYear' => null, 'birthYearEstimated' => false, 'age' => null];
    $rawDate = $data['dateOfBirth'] ?? null;
    if ($rawDate !== null && $rawDate !== '') {
        if (!is_string($rawDate) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/', $rawDate, $parts)
            || !checkdate((int)$parts[2], (int)$parts[3], (int)$parts[1])) {
            throw new InvalidArgumentException('Date de naissance invalide');
        }

        try {
            $parsed = new DateTimeImmutable($rawDate);
        } catch (Exception $e) {
            throw new InvalidArgumentException('Date de naissance invalide');
        }
        $date = new DateTimeImmutable($parsed->format('Y-m-d'));
        if ($date > $today) throw new InvalidArgumentException('La date de naissance ne peut pas être future');
        return array_replace($empty, ['dateOfBirth' => $date->format('Y-m-d'), 'age' => $date->diff($today)->y]);
    }
    $year = $data['birthYear'] ?? null;
    $age = $data['age'] ?? null;
    $estimated = $data['birthYearEstimated'] ?? false;
    if (!is_bool($estimated)) throw new InvalidArgumentException('Précision de naissance invalide');
    if ($year !== null) {
        if (!(is_int($year) || (is_string($year) && ctype_digit($year))) || (int)$year < 1900 || (int)$year > $currentYear) {
            throw new InvalidArgumentException('Année de naissance invalide');
        }
        $year = (int)$year;
    } elseif ($age !== null) {
        if (!(is_int($age) || (is_string($age) && ctype_digit($age))) || (int)$age < 0 || (int)$age > $currentYear - 1900) {
            throw new InvalidArgumentException('Âge invalide');
        }
        $year = $currentYear - (int)$age;
        $estimated = true;
    } else {
        return $empty;
    }
    return array_replace($empty, ['birthYear' => $year, 'birthYearEstimated' => $estimated, 'age' => $currentYear - $year]);
}

function normalizeChildrenBirthInformation(array $data, ?DateTimeImmutable $today = null): array {
    $children = $data['children'] ?? [];
    if (!is_array($children)) throw new InvalidArgumentException('Liste des enfants invalide');
    $normalized = [];
    foreach ($children as $child) {
        if (!is_array($child)) throw new InvalidArgumentException('Enfant invalide');
        $normalized[] = array_replace($child, normalizeContactBirthInformation($child, $today));
    }
    return $normalized;
}
