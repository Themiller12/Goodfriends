<?php
require_once 'config.php';
require_once 'FCMService.php';
require_once 'friend_contacts.php';

$database = new Database();
$db = $database->getConnection();

$method = $_SERVER['REQUEST_METHOD'];
$data = json_decode(file_get_contents('php://input'), true);

$userId = verifyToken();

// j***@d***.fr
function maskEmail($email) {
    $parts = explode('@', (string) $email, 2);
    if (count($parts) !== 2) {
        return '';
    }
    $domainParts = explode('.', $parts[1], 2);
    return mb_substr($parts[0], 0, 1) . '***@' . mb_substr($domainParts[0], 0, 1) . '***' . (isset($domainParts[1]) ? '.' . $domainParts[1] : '');
}

// SEARCH USERS - Rechercher des utilisateurs par email ou téléphone
if ($method === 'GET' && isset($_GET['action']) && $_GET['action'] === 'search') {
    
    if (!isset($_GET['query']) || !is_string($_GET['query']) || mb_strlen(trim($_GET['query'])) < 3) {
        sendResponse(false, 'Saisissez au moins 3 caractères', null, 400);
    }
    
    // Échapper les jokers LIKE pour empêcher d'énumérer l'annuaire avec % ou _
    $searchQuery = '%' . addcslashes(trim($_GET['query']), '\\%_') . '%';
    
    // On filtre les utilisateurs selon leurs paramètres de confidentialité :
    // - si allow_search_email=0, l'utilisateur n'apparaît pas lors d'une recherche par email
    // - si allow_search_phone=0, il n'apparaît pas lors d'une recherche par téléphone
    $query = "SELECT u.id, u.email, 
              COALESCE(NULLIF(p.first_name, ''), 'Prénom') as first_name, 
              COALESCE(NULLIF(p.last_name, ''), 'Non renseigné') as last_name, 
              p.phone, p.photo,
              COALESCE(p.privacy_allow_search_email, 1) AS allow_email,
              COALESCE(p.privacy_allow_search_phone, 1) AS allow_phone
              FROM users u
              LEFT JOIN user_profiles p ON u.id = p.user_id
              WHERE u.id != :user_id 
              AND (
                  (u.email LIKE :query AND COALESCE(p.privacy_allow_search_email, 1) = 1)
                  OR
                  (p.phone LIKE :query AND COALESCE(p.privacy_allow_search_phone, 1) = 1)
              )
              AND COALESCE(p.privacy_profile_public, 1) = 1
              LIMIT 20";
    
    $stmt = $db->prepare($query);
    $stmt->bindParam(':user_id', $userId);
    $stmt->bindParam(':query', $searchQuery);
    $stmt->execute();
    
    $users = [];
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        // Vérifier s'il y a déjà une demande en attente
        $checkQuery = "SELECT status FROM friend_requests 
                      WHERE ((sender_id = :user_id AND receiver_id = :target_id) 
                      OR (sender_id = :target_id AND receiver_id = :user_id))";
        $checkStmt = $db->prepare($checkQuery);
        $checkStmt->bindParam(':user_id', $userId);
        $checkStmt->bindParam(':target_id', $row['id']);
        $checkStmt->execute();
        
        $requestStatus = null;
        if ($checkStmt->rowCount() > 0) {
            $request = $checkStmt->fetch(PDO::FETCH_ASSOC);
            $requestStatus = $request['status'];
        }
        
        // Ne pas divulguer l'email / le téléphone qu'un utilisateur a choisi de ne pas rendre cherchable
        $users[] = [
            'id' => $row['id'],
            'email' => (int)$row['allow_email'] === 1 ? $row['email'] : maskEmail($row['email']),
            'firstName' => $row['first_name'],
            'lastName' => $row['last_name'],
            'phone' => (int)$row['allow_phone'] === 1 ? $row['phone'] : null,
            'photo' => $row['photo'],
            'requestStatus' => $requestStatus
        ];
    }
    
    sendResponse(true, 'Utilisateurs trouvés', $users);
}

// SEND REQUEST - Envoyer une demande d'ami
if ($method === 'POST' && isset($_GET['action']) && $_GET['action'] === 'send') {
    
    if (!isset($data['receiverId'])) {
        sendResponse(false, 'ID du destinataire requis', null, 400);
    }
    
    $receiverId = $data['receiverId'];
    
    // Vérifier que le destinataire existe
    $checkQuery = "SELECT id FROM users WHERE id = :id";
    $checkStmt = $db->prepare($checkQuery);
    $checkStmt->bindParam(':id', $receiverId);
    $checkStmt->execute();
    
    if ($checkStmt->rowCount() === 0) {
        sendResponse(false, 'Utilisateur non trouvé', null, 404);
    }
    
    // Vérifier qu'il n'y a pas déjà une demande
    $checkExisting = "SELECT id, status FROM friend_requests 
                     WHERE ((sender_id = :user_id AND receiver_id = :receiver_id) 
                     OR (sender_id = :receiver_id AND receiver_id = :user_id))";
    $existingStmt = $db->prepare($checkExisting);
    $existingStmt->bindParam(':user_id', $userId);
    $existingStmt->bindParam(':receiver_id', $receiverId);
    $existingStmt->execute();
    
    if ($existingStmt->rowCount() > 0) {
        $existing = $existingStmt->fetch(PDO::FETCH_ASSOC);
        if ($existing['status'] === 'pending') {
            sendResponse(false, 'Une demande est déjà en attente', null, 400);
        } else if ($existing['status'] === 'accepted') {
            sendResponse(false, 'Vous êtes déjà amis', null, 400);
        }
    }
    
    // Contact que l'expéditeur relie à ce futur ami (choisi dans l'application) : il sera relié à l'acceptation
    $senderContactId = null;
    if (isset($data['contactId']) && $data['contactId'] !== '') {
        if (!is_string($data['contactId']) || !isLinkableContact($db, $userId, $data['contactId'], $receiverId)) {
            sendResponse(false, 'Contact à relier invalide', null, 400);
        }
        $senderContactId = $data['contactId'];
    }

    $requestId = generateId();

    $query = "INSERT INTO friend_requests (id, sender_id, receiver_id, sender_contact_id, status)
              VALUES (:id, :sender_id, :receiver_id, :sender_contact_id, 'pending')";
    
    $stmt = $db->prepare($query);
    $stmt->bindParam(':id', $requestId);
    $stmt->bindParam(':sender_id', $userId);
    $stmt->bindParam(':receiver_id', $receiverId);
    $stmt->bindParam(':sender_contact_id', $senderContactId);
    
    if ($stmt->execute()) {
        // Envoyer une notification FCM au destinataire
        try {
            $fcmService = new FCMService();
            $senderQuery = "SELECT u.email, COALESCE(p.first_name, '') as first_name, COALESCE(p.last_name, '') as last_name
                            FROM users u
                            LEFT JOIN user_profiles p ON u.id = p.user_id
                            WHERE u.id = :user_id";
            $senderStmt = $db->prepare($senderQuery);
            $senderStmt->bindParam(':user_id', $userId);
            $senderStmt->execute();
            $sender = $senderStmt->fetch(PDO::FETCH_ASSOC);
            if ($sender) {
                $senderName = trim("{$sender['first_name']} {$sender['last_name']}") ?: $sender['email'];
                $fcmService->sendFriendRequestNotification($db, $receiverId, $userId, $senderName, $sender['email']);
            }
        } catch (Exception $e) {
            error_log('[FriendRequest FCM] Erreur: ' . $e->getMessage());
        }
        sendResponse(true, 'Demande envoyée avec succès', ['id' => $requestId], 201);
    } else {
        sendResponse(false, 'Erreur lors de l\'envoi de la demande', null, 500);
    }
}

// GET PENDING REQUESTS - Récupérer les demandes en attente (reçues)
if ($method === 'GET' && isset($_GET['action']) && $_GET['action'] === 'pending') {
    
    $query = "SELECT fr.id, fr.sender_id, fr.receiver_id, fr.created_at,
              u.email, 
              COALESCE(NULLIF(p.first_name, ''), 'Prénom') as first_name, 
              COALESCE(NULLIF(p.last_name, ''), 'Non renseigné') as last_name, 
              p.phone, p.date_of_birth, p.photo,
              COALESCE(p.privacy_profile_public, 1) AS profile_public
              FROM friend_requests fr
              JOIN users u ON fr.sender_id = u.id
              LEFT JOIN user_profiles p ON fr.sender_id = p.user_id
              WHERE fr.receiver_id = :user_id AND fr.status = 'pending'
              ORDER BY fr.created_at DESC";
    
    $stmt = $db->prepare($query);
    $stmt->bindParam(':user_id', $userId);
    $stmt->execute();
    
    $requests = [];
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        // Profil privé : téléphone et date de naissance ne sont partagés qu'une fois la demande acceptée
        $isPublic = (int)$row['profile_public'] === 1;
        $requests[] = [
            'id' => $row['id'],
            'senderId' => $row['sender_id'],
            'email' => $row['email'],
            'firstName' => $row['first_name'],
            'lastName' => $row['last_name'],
            'phone' => $isPublic ? $row['phone'] : null,
            'dateOfBirth' => $isPublic ? $row['date_of_birth'] : null,
            'photo' => $row['photo'],
            'createdAt' => $row['created_at']
        ];
    }
    
    sendResponse(true, 'Demandes récupérées', $requests);
}

// GET SENT REQUESTS - Récupérer les demandes envoyées (en attente)
if ($method === 'GET' && isset($_GET['action']) && $_GET['action'] === 'sent') {
    
    $query = "SELECT fr.id, fr.sender_id, fr.receiver_id, fr.created_at,
              u.email, 
              COALESCE(NULLIF(p.first_name, ''), 'Prénom') as first_name, 
              COALESCE(NULLIF(p.last_name, ''), 'Non renseigné') as last_name, 
              p.phone, p.photo,
              COALESCE(p.privacy_allow_search_email, 1) AS allow_email,
              COALESCE(p.privacy_allow_search_phone, 1) AS allow_phone
              FROM friend_requests fr
              JOIN users u ON fr.receiver_id = u.id
              LEFT JOIN user_profiles p ON fr.receiver_id = p.user_id
              WHERE fr.sender_id = :user_id AND fr.status = 'pending'
              ORDER BY fr.created_at DESC";
    
    $stmt = $db->prepare($query);
    $stmt->bindParam(':user_id', $userId);
    $stmt->execute();
    
    $requests = [];
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        $requests[] = [
            'id' => $row['receiver_id'],
            'email' => (int)$row['allow_email'] === 1 ? $row['email'] : maskEmail($row['email']),
            'firstName' => $row['first_name'],
            'lastName' => $row['last_name'],
            'phone' => (int)$row['allow_phone'] === 1 ? $row['phone'] : null,
            'photo' => $row['photo'],
            'requestStatus' => 'pending'
        ];
    }
    
    sendResponse(true, 'Demandes envoyées récupérées', $requests);
}

// ACCEPT REQUEST - Accepter une demande d'ami
if ($method === 'POST' && isset($_GET['action']) && $_GET['action'] === 'accept') {
    
    if (!isset($data['requestId'])) {
        sendResponse(false, 'ID de la demande requis', null, 400);
    }
    
    $requestId = $data['requestId'];
    
    // Vérifier que la demande existe et est pour cet utilisateur
    $checkQuery = "SELECT sender_id, receiver_id, sender_contact_id FROM friend_requests 
                   WHERE id = :id AND receiver_id = :user_id AND status = 'pending'";
    $checkStmt = $db->prepare($checkQuery);
    $checkStmt->bindParam(':id', $requestId);
    $checkStmt->bindParam(':user_id', $userId);
    $checkStmt->execute();
    
    if ($checkStmt->rowCount() === 0) {
        sendResponse(false, 'Demande non trouvée', null, 404);
    }
    
    $request = $checkStmt->fetch(PDO::FETCH_ASSOC);
    $senderId = $request['sender_id'];
    $receiverId = $request['receiver_id'];
    // Contact que le sender avait choisi en envoyant la demande ; contact choisi par le receiver (ou création forcée)
    $senderContactId = !empty($request['sender_contact_id']) ? $request['sender_contact_id'] : null;
    $linkContactId = isset($data['linkContactId']) && is_string($data['linkContactId']) && $data['linkContactId'] !== '' ? $data['linkContactId'] : null;
    $createNew = isset($data['createNew']) && $data['createNew'] === true;
    if ($linkContactId !== null && !isLinkableContact($db, $receiverId, $linkContactId, $senderId)) {
        sendResponse(false, 'Contact à relier invalide', null, 400);
    }
    
    // Commencer une transaction
    $db->beginTransaction();
    
    try {
        // Mettre à jour le statut de la demande
        $updateQuery = "UPDATE friend_requests SET status = 'accepted', updated_at = NOW() 
                       WHERE id = :id";
        $updateStmt = $db->prepare($updateQuery);
        $updateStmt->bindParam(':id', $requestId);
        $updateStmt->execute();
        
        // Créer les contacts pour les deux utilisateurs
        // Récupérer les infos du sender
        $senderQuery = "SELECT u.email, p.first_name, p.last_name, p.phone, p.date_of_birth, 
                       p.photo, p.bio as notes
                       FROM users u
                       LEFT JOIN user_profiles p ON u.id = p.user_id
                       WHERE u.id = :sender_id";
        $senderStmt = $db->prepare($senderQuery);
        $senderStmt->bindParam(':sender_id', $senderId);
        $senderStmt->execute();
        $senderInfo = $senderStmt->fetch(PDO::FETCH_ASSOC);
        
        // Récupérer les infos du receiver
        $receiverQuery = "SELECT u.email, p.first_name, p.last_name, p.phone, p.date_of_birth, 
                         p.photo, p.bio as notes
                         FROM users u
                         LEFT JOIN user_profiles p ON u.id = p.user_id
                         WHERE u.id = :receiver_id";
        $receiverStmt = $db->prepare($receiverQuery);
        $receiverStmt->bindParam(':receiver_id', $receiverId);
        $receiverStmt->execute();
        $receiverInfo = $receiverStmt->fetch(PDO::FETCH_ASSOC);
        
        // Relier le sender à un contact existant du receiver (choisi par lui, sinon reconnu par compte, e-mail ou
        // téléphone) ou en créer un : jamais de doublon, et les informations déjà saisies ne sont pas modifiées.
        $senderLink = linkFriendContact($db, $receiverId, $senderId, $senderInfo, $linkContactId, $createNew);
        $contactId1 = $senderLink['contactId'];
        
        // Même chose pour le sender : le contact qu'il avait choisi en envoyant la demande, sinon un contact reconnu
        $receiverLink = linkFriendContact($db, $senderId, $receiverId, $receiverInfo, $senderContactId);
        $contactId2 = $receiverLink['contactId'];
        
        $db->commit();
        
        sendResponse(true, 'Demande acceptée et contacts créés', [
            'contactId1' => $contactId1,
            'contactId2' => $contactId2,
            // Vrai si un nouveau contact a été créé (faux : un contact existant a été relié)
            'contactCreated' => $senderLink['created']
        ], 200);
        
    } catch (Exception $e) {
        $db->rollBack();
        error_log('Erreur acceptation demande ami: ' . $e->getMessage());
        sendResponse(false, 'Erreur lors de l\'acceptation', null, 500);
    }
}

// REJECT REQUEST - Refuser une demande d'ami
if ($method === 'POST' && isset($_GET['action']) && $_GET['action'] === 'reject') {
    
    if (!isset($data['requestId'])) {
        sendResponse(false, 'ID de la demande requis', null, 400);
    }
    
    $requestId = $data['requestId'];
    
    // Vérifier que la demande existe et est pour cet utilisateur
    $checkQuery = "SELECT id FROM friend_requests 
                   WHERE id = :id AND receiver_id = :user_id AND status = 'pending'";
    $checkStmt = $db->prepare($checkQuery);
    $checkStmt->bindParam(':id', $requestId);
    $checkStmt->bindParam(':user_id', $userId);
    $checkStmt->execute();
    
    if ($checkStmt->rowCount() === 0) {
        sendResponse(false, 'Demande non trouvée', null, 404);
    }
    
    $updateQuery = "UPDATE friend_requests SET status = 'rejected', updated_at = NOW() 
                   WHERE id = :id";
    $updateStmt = $db->prepare($updateQuery);
    $updateStmt->bindParam(':id', $requestId);
    
    if ($updateStmt->execute()) {
        sendResponse(true, 'Demande refusée');
    } else {
        sendResponse(false, 'Erreur lors du refus', null, 500);
    }
}

// GET MUTUAL FRIENDS LIST - Récupérer la liste des IDs des amis mutuels acceptés
if ($method === 'GET' && isset($_GET['action']) && $_GET['action'] === 'friends') {
    $query = "SELECT 
                CASE WHEN fr.sender_id = :user_id1 THEN fr.receiver_id ELSE fr.sender_id END as friend_id
              FROM friend_requests fr
              WHERE (fr.sender_id = :user_id2 OR fr.receiver_id = :user_id3)
              AND fr.status = 'accepted'";
    $stmt = $db->prepare($query);
    $stmt->bindParam(':user_id1', $userId);
    $stmt->bindParam(':user_id2', $userId);
    $stmt->bindParam(':user_id3', $userId);
    $stmt->execute();
    $friendIds = [];
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        $friendIds[] = $row['friend_id'];
    }
    sendResponse(true, 'Amis mutuels récupérés', $friendIds);
}

sendResponse(false, 'Action non reconnue', null, 400);
?>
