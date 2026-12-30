# Guide de démarrage - Goodfriends

## ✅ Application créée avec succès!

L'application Goodfriends est maintenant prête à être lancée.

## 🚀 Lancement de l'application

### Pour Android:
1. Assurez-vous qu'un émulateur Android est lancé ou qu'un appareil est connecté
2. Exécutez:
```bash
npm run android
```

### Pour iOS (macOS uniquement):
1. Installez d'abord les pods:
```bash
cd ios && pod install && cd ..
```
2. Lancez l'application:
```bash
npm run ios
```

## 📱 Utilisation de l'application

### Première utilisation:
1. **Créer un compte**: Cliquez sur "Pas encore de compte ? Inscrivez-vous"
2. Remplissez vos informations (nom, prénom, email, mot de passe)
3. Vous serez automatiquement connecté

### Fonctionnalités principales:

#### 👤 Profil utilisateur
- Accédez à votre profil via le bouton "Profil" en haut à droite
- Ajoutez vos informations personnelles
- Créez et gérez vos groupes de contacts

#### ➕ Ajouter des contacts
- Cliquez sur le bouton "+" en bas à droite de l'écran d'accueil
- Remplissez les informations du contact
- Ajoutez-le à un groupe si vous le souhaitez

#### 🔍 Rechercher des contacts
- Utilisez la barre de recherche sur l'écran d'accueil
- Recherchez par nom ou prénom

#### 📊 Visualisation
- **Mode Graphe**: Visualisez vos contacts sous forme de bulles
- **Mode Liste**: Affichez vos contacts dans une liste classique
- Cliquez sur un contact pour voir ses informations synthétisées

#### 👨‍👩‍👧‍👦 Groupes
- Créez des groupes (Famille, Amis, Travail, Autre)
- Organisez vos contacts par groupes
- Gérez vos groupes depuis votre profil

## 🛠️ Développement

### Structure des fichiers:
```
src/
├── navigation/          # Configuration de la navigation
│   └── AppNavigator.tsx
├── screens/            # Écrans de l'application
│   ├── LoginScreen.tsx
│   ├── RegisterScreen.tsx
│   ├── HomeScreen.tsx
│   ├── AddContactScreen.tsx
│   ├── ContactDetailScreen.tsx
│   ├── ProfileScreen.tsx
│   └── GroupsScreen.tsx
├── services/           # Logique métier
│   ├── AuthService.ts
│   ├── StorageService.ts
│   └── ContactService.ts
└── types/             # Types TypeScript
    └── index.ts
```

### Données stockées localement:
- Compte utilisateur
- Profil utilisateur
- Contacts
- Groupes

Toutes les données sont stockées avec AsyncStorage et persistent entre les sessions.

## 🔧 Dépendances installées:
- `@react-navigation/native` - Navigation
- `@react-navigation/native-stack` - Stack navigation
- `react-native-screens` - Optimisation des écrans
- `react-native-safe-area-context` - Gestion des zones sûres
- `@react-native-async-storage/async-storage` - Stockage local
- `@react-native-community/datetimepicker` - Sélecteur de dates
- `@react-native-picker/picker` - Sélecteur de valeurs

## 📝 Prochaines améliorations possibles:

1. **Photos de profil et contacts**
   - Utiliser `react-native-image-picker`
   - Stocker les images en base64 ou dans le système de fichiers

2. **Graphe de relations amélioré**
   - Utiliser `react-native-svg` et `d3` pour des visualisations plus riches
   - Afficher les liens entre contacts

3. **Relations familiales avancées**
   - Créer un écran dédié pour gérer les relations
   - Permettre d'ajouter des relations directement depuis le détail d'un contact

4. **Export/Import de données**
   - Exporter en JSON
   - Importer des contacts depuis le carnet d'adresses du téléphone

5. **Notifications**
   - Rappels pour les anniversaires
   - Utiliser `react-native-push-notification`

6. **Synchronisation cloud**
   - Firebase ou autre backend
   - Synchronisation multi-appareils

## 🐛 Debugging

Si l'application ne se lance pas:
1. Vérifiez que Metro est en cours d'exécution
2. Nettoyez le cache: `npx react-native start --reset-cache`
3. Pour Android: `cd android && ./gradlew clean && cd ..`
4. Pour iOS: `cd ios && pod install && cd ..`

## 📚 Ressources

- [Documentation React Native](https://reactnative.dev/)
- [React Navigation](https://reactnavigation.org/)
- [AsyncStorage](https://react-native-async-storage.github.io/async-storage/)

---

Bonne utilisation de Goodfriends! 🎉

## Informations de naissance et import téléphone

Les formulaires de création et modification d'un contact et de ses enfants proposent deux choix : « Date complète » ou « Année / Âge ». Modifier l'année ou l'âge calcule automatiquement l'autre valeur. L'année ou l'âge calculé sans jour/mois est indiqué comme approximatif. L'année est conservée séparément : aucune date fictive n'est créée, et les contacts et enfants sans date complète n'ont pas de rappels ou événements calendrier. Les contacts concernés sont exclus de la liste des anniversaires. Le formulaire de modification d'un enfant apparaît directement dans sa carte ; annuler conserve ses informations précédentes.

Sur la fiche du contact, appuyer sur un enfant ouvre une modale de consultation avec sa naissance, son sexe, ses notes et les cadeaux offerts. Les informations absentes sont indiquées explicitement.

L'import du téléphone affiche un chargement dès l'ouverture de la modale, charge le répertoire sans les photos et utilise une liste virtualisée. La recherche accepte les noms sans accents, les numéros et les emails.

Déployer `api/contacts.php`, `api/relationships.php` et `api/birth_information.php`, puis appliquer `api/sql/2026-11-29_contact_birth_year.sql` et `api/sql/2026-11-29_child_birth_year.sql` sur les bases existantes pour conserver les nouvelles informations.

## Conversations

- La liste des conversations est conservée localement par compte et rafraîchie en arrière-plan.
- Les conversations s'ouvrent sur le dernier message, sans ouvrir le clavier.
- Le bouton `⋮` ouvre les options : recherche dans tout l'historique déchiffré sur l'appareil, galerie des photos, fichiers et messages vocaux, notifications désactivées pendant 1 h, 6 h, 24 h ou jusqu'à réactivation.
- Les options de groupe permettent le renommage et l'affichage des membres. Le créateur peut ajouter/retirer des amis et supprimer le groupe. Un membre ajouté n'a pas les clés des anciens messages chiffrés.
- Les options de conversation s'ouvrent sur les neuf médias les plus récents, avec la recherche juste à côté. Un bouton « Tout afficher » donne accès à la galerie complète ; « Afficher moins » rétablit l'aperçu. La recherche reste complète, sans limite de neuf messages. Les notifications et la gestion du groupe sont regroupées dans des cartes sous les résultats.
- Les messages restent interactifs lorsque le clavier est ouvert ; l'ouverture des réactions le ferme sans effacer le brouillon. Les réactions et le bouton « … » restent sur une seule ligne, en privé comme en groupe. Ce bouton ouvre une modale séparée pour répondre, partager, copier le texte, enregistrer une photo ou supprimer son propre message de groupe.
- Le réseau et les fiches contact réutilisent les squelettes pulsants et les points animés des conversations, sans masquer le réseau déjà disponible en cache.

Après mise à jour, recompiler l'application native (`npm run android` ; sous macOS, installer les pods avant `npm run ios`). Déployer les fichiers PHP modifiés et le nouvel endpoint `api/conversation_settings.php`, puis appliquer `api/sql/2026-11-29_conversation_settings.sql` pour les bases existantes. La mise en sourdine nécessite une connexion pour être confirmée par le serveur et s'applique aussi aux notifications reçues lorsque l'application est fermée.
