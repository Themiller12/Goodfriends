import React, {useCallback, useEffect, useState} from 'react';
import {View, Text, StyleSheet, TouchableOpacity} from 'react-native';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import Modal from './AppModal';
import AppLockSetupModal from './AppLockSetupModal';
import ModalCloseButton from './ModalCloseButton';
import {useTheme} from '../context/ThemeContext';
import {Neutral, Spacing, Radius, Shadow} from '../theme/designSystem';
import AppLockService from '../services/AppLockService';
import AuthService from '../services/AuthService';

// Propose une seule fois de protéger l'application par un code / la biométrie (jamais obligatoire).
const AppLockOffer: React.FC = () => {
  const {theme} = useTheme();
  const [offerVisible, setOfferVisible] = useState(false);
  const [setupVisible, setSetupVisible] = useState(false);

  const checkOffer = useCallback(async () => {
    if (!(await AuthService.isLoggedIn())) return;
    if (await AppLockService.shouldOffer()) setOfferVisible(true);
  }, []);

  useEffect(() => {
    // Laisse l'accueil s'afficher avant de proposer
    const timer = setTimeout(checkOffer, 1500);
    const unsubscribe = AuthService.onAuthChange(loggedIn => {
      if (loggedIn) setTimeout(checkOffer, 1500);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [checkOffer]);

  const dismiss = () => {
    setOfferVisible(false);
    AppLockService.markOffered();
  };

  const startSetup = () => {
    setOfferVisible(false);
    setSetupVisible(true);
  };

  const finishSetup = () => {
    setSetupVisible(false);
    AppLockService.markOffered();
  };

  return (
    <>
      <Modal visible={offerVisible} transparent animationType="fade" onRequestClose={dismiss}>
        <View style={S.overlay}>
          <View style={S.card}>
            <ModalCloseButton onPress={dismiss} corner />
            <View style={[S.icon, {backgroundColor: theme.primary + '18'}]}>
              <MaterialIcons name="lock-outline" size={36} color={theme.primary} />
            </View>
            <Text style={S.title}>Protéger Goodfriends ?</Text>
            <Text style={S.text}>
              Définissez un code, ou utilisez votre empreinte ou la reconnaissance faciale, pour sécuriser
              l'accès à vos contacts et à vos messages. C'est facultatif et modifiable à tout moment dans
              Paramètres → Verrouillage.
            </Text>
            <TouchableOpacity style={[S.primaryBtn, {backgroundColor: theme.primary}]} onPress={startSetup} activeOpacity={0.85}>
              <Text style={S.primaryText}>Configurer</Text>
            </TouchableOpacity>
            <TouchableOpacity style={S.secondaryBtn} onPress={dismiss}>
              <Text style={[S.secondaryText, {color: theme.primary}]}>Plus tard</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <AppLockSetupModal visible={setupVisible} mode="create" onClose={finishSetup} onDone={finishSetup} />
    </>
  );
};

const S = StyleSheet.create({
  overlay: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, backgroundColor: 'transparent'},
  card: {
    alignSelf: 'stretch',
    backgroundColor: Neutral[0],
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    ...Shadow.lg,
  },
  icon: {width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.base},
  title: {fontSize: 20, fontWeight: '700', color: Neutral[800], marginTop: Spacing.base},
  text: {fontSize: 14, color: Neutral[500], textAlign: 'center', marginTop: 8, marginBottom: Spacing.lg, lineHeight: 20},
  primaryBtn: {alignSelf: 'stretch', height: 50, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center'},
  primaryText: {color: '#FFF', fontSize: 16, fontWeight: '700'},
  secondaryBtn: {paddingVertical: Spacing.md, marginTop: 4},
  secondaryText: {fontSize: 15, fontWeight: '600'},
});

export default AppLockOffer;
