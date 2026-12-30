-- Index pour la liste des conversations (messages.php?action=conversations), interrogée toutes les 5 secondes :
-- recherche du dernier message d'un échange et comptage des non lus sans parcourir toute la table.
-- À exécuter une seule fois (CREATE INDEX échoue si l'index existe déjà).

CREATE INDEX idx_messages_pair_time ON messages (sender_id, receiver_id, created_at);
CREATE INDEX idx_messages_receiver_peer ON messages (receiver_id, sender_id, created_at, is_read);

-- Retour arrière :
-- DROP INDEX idx_messages_pair_time ON messages;
-- DROP INDEX idx_messages_receiver_peer ON messages;
