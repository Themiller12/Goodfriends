-- Notes datées, idées cadeaux et rythme de contact par contact.
-- À exécuter une seule fois avant de déployer contacts.php, contact_notes.php et contact_gifts.php.

CREATE TABLE contact_notes (
    id VARCHAR(50) PRIMARY KEY,
    contact_id VARCHAR(50) NOT NULL,
    kind VARCHAR(20) NOT NULL DEFAULT 'note',
    content TEXT NOT NULL,
    event_date DATE NULL,
    date_precision ENUM('day', 'month', 'year') NOT NULL DEFAULT 'day',
    remind_on DATE NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
    INDEX idx_contact_id (contact_id),
    INDEX idx_remind_on (remind_on)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE contact_gifts (
    id VARCHAR(50) PRIMARY KEY,
    contact_id VARCHAR(50) NOT NULL,
    title VARCHAR(200) NOT NULL,
    status ENUM('idea', 'offered') NOT NULL DEFAULT 'idea',
    budget DECIMAL(10, 2) NULL,
    occasion VARCHAR(100) NULL,
    offered_on DATE NULL,
    notes TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
    INDEX idx_contact_id (contact_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- NULL : rythme par défaut de l'application ; 0 : aucun rappel pour ce contact ; sinon nombre de jours
ALTER TABLE contacts ADD COLUMN contact_frequency_days INT NULL;

-- Retour arrière :
-- ALTER TABLE contacts DROP COLUMN contact_frequency_days;
-- DROP TABLE contact_gifts;
-- DROP TABLE contact_notes;
