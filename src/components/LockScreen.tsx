import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Alert,
  AppState,
  Modal as NativeModal,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import PinPad from './PinPad';
import {useTheme} from '../context/ThemeContext';
import {Neutral, Spacing} from '../theme/designSystem';
import AppLockService from '../services/AppLockService';

interface Props {
  // Appelé quand l'utilisateur choisit de se déconnecter faute de code
  onForgotPin: () => void;
}

// Écran de verrouillage affiché par-dessus toute l'application (y compris les modales ouvertes)
const LockScreen: React.FC<Props> = ({onForgotPin}) => {
  const {theme} = useTheme();
  const insets = useSafeAreaInsets();
  const [locked, setLocked] = useState(AppLockService.isLocked());
  const [biometric, setBiometric] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [lockout, setLockout] = useState(0);
  const prompting = useRef(false);

  useEffect(() => {
    const sync = () => setLocked(AppLockService.isLocked());
    sync();
    return AppLockService.subscribe(sync);
  }, []);

  const tryBiometric = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    try {
      const result = await AppLockService.authenticateBiometric('Déverrouiller Goodfriends');
      if (result === 'success') AppLockService.unlock();
    } finally {
      prompting.current = false;
    }
  }, []);

  // À chaque verrouillage : état de la biométrie, puis invite automatique
  useEffect(() => {
    if (!locked) return;
    setError(null);
    setResetKey(k => k + 1);
    let active = true;
    (async () => {
      const config = await AppLockService.getConfig();
      const available = config.biometric && (await AppLockService.getBiometricStatus()) === 'available';
      if (!active) return;
      setBiometric(available);
      setLockout(await AppLockService.getLockoutSeconds());
      if (available && AppState.currentState === 'active') {
        setTimeout(() => active && tryBiometric(), 300);
      }
    })();
    return () => {
      active = false;
    };
  }, [locked, tryBiometric]);

  useEffect(() => {
    if (lockout <= 0) return;
    const timer = setInterval(() => setLockout(s => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [lockout > 0]);

  const handlePin = async (pin: string) => {
    if (await AppLockService.verifyPin(pin)) {
      AppLockService.unlock();
      return;
    }
    const wait = await AppLockService.getLockoutSeconds();
    setLockout(wait);
    setError(wait > 0 ? null : 'Code incorrect');
    setResetKey(k => k + 1);
  };

  const confirmForgot = () => {
    Alert.alert(
      'Code oublié ?',
      'Pour retrouver l\'accès, vous devez vous déconnecter. Vos données restent sur votre compte et reviendront à la prochaine connexion.',
      [
        {text: 'Annuler', style: 'cancel'},
        {text: 'Se déconnecter', style: 'destructive', onPress: onForgotPin},
      ],
    );
  };

  return (
    <NativeModal
      visible={locked}
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {}}>
      <View style={[S.container, {backgroundColor: theme.background, paddingTop: insets.top + Spacing.xxl, paddingBottom: insets.bottom + Spacing.base}]}>
        <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
        <View style={[S.lockIcon, {backgroundColor: theme.primary + '18'}]}>
          <MaterialIcons name="lock" size={32} color={theme.primary} />
        </View>
        <PinPad
          title="Goodfriends est verrouillé"
          subtitle={lockout > 0 ? `Trop d'essais. Réessayez dans ${lockout} s.` : 'Saisissez votre code'}
          error={error}
          resetKey={resetKey}
          disabled={lockout > 0}
          onComplete={handlePin}
          leftAction={
            biometric ? (
              <TouchableOpacity style={S.bioBtn} onPress={tryBiometric} accessibilityLabel="Utiliser la biométrie">
                <MaterialIcons name="fingerprint" size={32} color={theme.primary} />
              </TouchableOpacity>
            ) : null
          }
        />
        <TouchableOpacity onPress={confirmForgot} style={S.forgot}>
          <Text style={[S.forgotText, {color: theme.primary}]}>Code oublié ?</Text>
        </TouchableOpacity>
      </View>
    </NativeModal>
  );
};

const S = StyleSheet.create({
  container: {flex: 1, alignItems: 'center'},
  lockIcon: {width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.lg},
  bioBtn: {width: 84, height: 64, alignItems: 'center', justifyContent: 'center'},
  forgot: {marginTop: 'auto', padding: Spacing.base},
  forgotText: {fontSize: 14, fontWeight: '600', color: Neutral[600]},
});

export default LockScreen;
