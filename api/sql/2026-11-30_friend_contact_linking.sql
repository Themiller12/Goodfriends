-- Liaison d'un ami GoodFriends à un contact existant : contact choisi par l'expéditeur de la demande et
-- propositions de complétion du contact avec les informations du profil de l'ami.
-- À exécuter une seule fois avant de déployer friend_requests.php et contacts.php.

ALTER TABLE friend_requests ADD COLUMN sender_contact_id VARCHAR(50) NULL;

CREATE TABLE contact_link_proposals (
    contact_id VARCHAR(50) PRIMARY KEY,
    user_id VARCHAR(50) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Retour arrière :
-- DROP TABLE contact_link_proposals;
-- ALTER TABLE friend_requests DROP COLUMN sender_contact_id;
