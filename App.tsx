/**
 * Goodfriends App
 * @format
 */

import 'react-native-get-random-values';
import React, {useEffect, useRef, useState} from 'react';
import {StatusBar, AppState, AppStateStatus, Alert} from 'react-native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {NavigationContainerRef} from '@react-navigation/native';
import PushNotification from 'react-native-push-notification';
import {
  getMessaging,
  onNotificationOpenedApp,
  getInitialNotification,
} from '@react-native-firebase/messaging';
import AppNavigator from './src/navigation/AppNavigator';
import NotificationService from './src/services/NotificationService';
import MessageService from './src/services/MessageService';
import FriendRequestService from './src/services/FriendRequestService';
import OutboxService from './src/services/OutboxService';
import AuthService from './src/services/AuthService';
import ShareService from './src/services/ShareService';
import AppLockService from './src/services/AppLockService';
import LockScreen from './src/components/LockScreen';
import AppLockOffer from './src/components/AppLockOffer';
import {startNotificationsForUser, stopNotificationsForUser} from './src/services/PushSetup';
import {ThemeProvider} from './src/context/ThemeContext';
import {KeyboardProvider} from 'react-native-keyboard-controller';

function App(): React.JSX.Element {
  const navigationRef = useRef<NavigationContainerRef<any>>(null);
  // L'état de verrouillage est connu avant d'afficher quoi que ce soit (pas d'éclair de l'accueil)
  const [lockReady, setLockReady] = useState(false);
  useEffect(() => {
    AppLockService.init().finally(() => setLockReady(true));
  }, []);
  // Stocke la notification cold-start en attendant que le navigator soit prêt
  const pendingNavRef = useRef<{type: string; data: Record<string, string>} | null>(null);

  const navigateFromNotification = (type: string, data: Record<string, string>) => {
    const nav = navigationRef.current;
    if (!nav?.isReady()) return;
    if (type === 'message' && data.senderId) {
      nav.navigate('Chat', {
        otherUserId: data.senderId,
        otherUserEmail: data.senderEmail || '',
        otherUserFirstName: data.senderFirstName || data.senderName || '',
        otherUserLastName: data.senderLastName || '',
      });
    } else if (type === 'friend_request') {
      nav.navigate('MyFriends');
    } else if ((type === 'group_message' || type === 'group_added') && data.groupId) {
      nav.navigate('GroupChat', {groupId: data.groupId});
    }
  };

  const handleNavigatorReady = () => {
    if (pendingNavRef.current) {
      const {type, data} = pendingNavRef.current;
      pendingNavRef.current = null;
      navigateFromNotification(type, data);
    }
    openPendingShare();
  };

  // Contenu partagé depuis une autre application (galerie, fichiers…) : choix de la conversation
  const openPendingShare = async () => {
    const nav = navigationRef.current;
    if (!nav?.isReady()) return;
    const share = await ShareService.consumePending();
    if (!share) return;
    if (!(await AuthService.isLoggedIn())) {
      Alert.alert('Connexion requise', 'Connectez-vous à Goodfriends puis partagez à nouveau le contenu.');
      return;
    }
    nav.navigate('ShareTarget', {share});
  };

  useEffect(() => {
    // Configurer le gestionnaire de notifications locales (react-native-push-notification)
    PushNotification.configure({
      onNotification: function (notification: any) {
        console.log('NOTIFICATION CLICKED:', notification);

        // Sur Android, les données peuvent être dans userInfo ou data selon la version
        const info = notification.userInfo ?? notification.data ?? {};
        const {type, senderId, senderEmail, senderName, senderFirstName, senderLastName, groupId} = info;
        if (type) {
          setTimeout(() => navigateFromNotification(type, {senderId, senderEmail, senderName, senderFirstName, senderLastName, groupId}), 500);
        }

        // Nécessaire pour iOS
        notification.finish('UIBackgroundFetchResultNoData');
      },
      permissions: {
        alert: true,
        badge: true,
        sound: true,
      },
      popInitialNotification: true,
      requestPermissions: false,
    });

    const unsubscribeShare = ShareService.subscribe(openPendingShare);

    // Listener Firebase : tap sur notification depuis l'arrière-plan
    const unsubscribeFCM = onNotificationOpenedApp(getMessaging(), (remoteMessage) => {
      console.log('[FCM] Notification ouverte (background):', remoteMessage);
      const data = (remoteMessage.data || {}) as Record<string, string>;
      if (data.type) {
        setTimeout(() => navigateFromNotification(data.type, data), 500);
      }
    });

    // Listener Firebase : app complètement fermée, ouverte via notification
    getInitialNotification(getMessaging()).then((remoteMessage) => {
      if (!remoteMessage?.data?.type) return;
      // Stocker en attente : le navigator n'est pas encore prêt au moment où cette promesse résout
      pendingNavRef.current = {
        type: String(remoteMessage.data.type),
        data: remoteMessage.data as Record<string, string>,
      };
    });
    // Initialiser les notifications au démarrage de l'app
    const initNotifications = async () => {
      try {
        // Demander les permissions
        await NotificationService.requestPermissions();
        
        // Vérifier si l'utilisateur est connecté avant de vérifier les notifications
        const isLoggedIn = await AuthService.isLoggedIn();
        
        if (isLoggedIn) {
          // Firebase Cloud Messaging + notifications d'anniversaire
          await startNotificationsForUser();
          
          // Renvoyer les messages restés en attente (hors ligne lors de la session précédente)
          OutboxService.flush();

          // Vérifier les nouveaux messages et demandes d'ami
          await MessageService.checkNewMessages();
          await FriendRequestService.checkNewFriendRequests();
        }
      } catch (error) {
        console.error('Error initializing notifications:', error);
      }
    };

    initNotifications();

    // Vérifier les notifications lorsque l'application revient en premier plan
    const handleAppStateChange = async (nextAppState: AppStateStatus) => {
      AppLockService.handleAppState(nextAppState);
      if (nextAppState === 'active') {
        // Vérifier si l'utilisateur est connecté avant de vérifier les notifications
        const isLoggedIn = await AuthService.isLoggedIn();
        if (isLoggedIn) {
          MessageService.checkNewMessages();
          FriendRequestService.checkNewFriendRequests();
          OutboxService.flush();
        }
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      subscription.remove();
      unsubscribeFCM();
      unsubscribeShare();
    };
  }, []);

  // Code de verrouillage oublié : déconnexion (le verrouillage est désactivé par la déconnexion)
  const handleForgotPin = async () => {
    try {
      await stopNotificationsForUser();
      await AuthService.logout();
    } catch (error) {
      console.error('Error logging out:', error);
    }
    AppLockService.unlock();
    navigationRef.current?.reset({index: 0, routes: [{name: 'Login'}]});
  };

  return (
    <ThemeProvider>
      <GestureHandlerRootView style={{flex: 1}}>
        <SafeAreaProvider>
          <KeyboardProvider>
            <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
            {lockReady && <AppNavigator ref={navigationRef} onReady={handleNavigatorReady} />}
            {lockReady && <AppLockOffer />}
            {lockReady && <LockScreen onForgotPin={handleForgotPin} />}
          </KeyboardProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ThemeProvider>
  );
}

export default App;
