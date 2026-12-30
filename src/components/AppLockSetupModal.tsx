import React, {useCallback, useEffect, useState} from 'react';
import {View, Text, StyleSheet, TouchableOpacity, ActivityIndicator} from 'react-native';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import Modal from './AppModal';
import PinPad from './PinPad';
import ModalCloseButton from './ModalCloseButton';
import {useTheme} from '../context/ThemeContext';
import {Neutral, Spacing, Radius} from '../theme/designSystem';
import AppLockService from '../services/AppLockService';

type Step = 'verify' | 'create' | 'confirm' | 'biometric';

interface Props {
  visible: boolean;
  // 'change' demande d'abord le code actuel
  mode: 'create' | 'change';
  onClose: () => void;
  // Appelé quand le code (et éventuellement la biométrie) est enregistré
  onDone: () => void;
}

const AppLockSetupModal: React.FC<Props> = ({visible, mode, onClose, onDone}) => {
  const {theme} = useTheme();
  const [step, setStep] = useState<Step>('create');
  const [firstPin, setFirstPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setStep(mode === 'change' ? 'verify' : 'create');
    setFirstPin('');
    setError(null);
    setResetKey(k => k + 1);
    AppLockService.getBiometricStatus().then(status => setBiometricAvailable(status === 'available'));
  }, [visible, mode]);

  const fail = (message: string) => {
    setError(message);
    setResetKey(k => k + 1);
  };

  const handlePin = useCallback(
    async (pin: string) => {
      setError(null);
      if (step === 'verify') {
        const lockout = await AppLockService.getLockoutSeconds();
        if (lockout > 0) return fail(`Trop d'essais. Réessayez dans ${lockout} s.`);
        if (await AppLockService.verifyPin(pin)) {
          setStep('create');
          setResetKey(k => k + 1);
        } else {
          fail('Code incorrect');
        }
      } else if (step === 'create') {
        setFirstPin(pin);
        setStep('confirm');
        setResetKey(k => k + 1);
      } else if (step === 'confirm') {
        if (pin !== firstPin) {
          setStep('create');
          setFirstPin('');
          return fail('Les codes ne correspondent pas, recommencez');
        }
        setBusy(true);
        try {
          await AppLockService.enable(pin);
          const alreadyBiometric = (await AppLockService.getConfig()).biometric;
          if (biometricAvailable && !alreadyBiometric) {
            setStep('biometric');
          } else {
            onDone();
          }
        } catch {
          fail("Impossible d'enregistrer le code");
        } finally {
          setBusy(false);
        }
      }
    },
    [step, firstPin, biometricAvailable, onDone],
  );

  const enableBiometric = async () => {
    setBusy(true);
    const result = await AppLockService.authenticateBiometric('Activer le déverrouillage biométrique');
    if (result === 'success') {
      await AppLockService.setBiometric(true);
      onDone();
    } else if (result === 'failed') {
      setError('Authentification impossible. Vérifiez vos empreintes ou votre visage dans les réglages du téléphone.');
    }
    setBusy(false);
  };

  const titles: Record<Exclude<Step, 'biometric'>, {title: string; subtitle: string}> = {
    verify: {title: 'Code actuel', subtitle: 'Saisissez votre code actuel'},
    create: {title: 'Choisissez un code', subtitle: '6 chiffres, demandés à l\'ouverture de l\'application'},
    confirm: {title: 'Confirmez le code', subtitle: 'Saisissez-le une seconde fois'},
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={S.overlay}>
        <View style={S.sheet}>
          <View style={S.header}>
            <ModalCloseButton onPress={onClose} />
          </View>
          {step === 'biometric' ? (
            <View style={S.biometric}>
              <View style={[S.biometricIcon, {backgroundColor: theme.primary + '18'}]}>
                <MaterialIcons name="fingerprint" size={48} color={theme.primary} />
              </View>
              <Text style={S.biometricTitle}>Déverrouillage biométrique</Text>
              <Text style={S.biometricText}>
                Utilisez votre empreinte ou la reconnaissance faciale du téléphone à la place du code.
                Le code reste disponible en secours.
              </Text>
              {error ? <Text style={S.error}>{error}</Text> : null}
              <TouchableOpacity
                style={[S.primaryBtn, {backgroundColor: theme.primary}]}
                onPress={enableBiometric}
                disabled={busy}
                activeOpacity={0.85}>
                {busy ? <ActivityIndicator color="#FFF" /> : <Text style={S.primaryText}>Activer</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={S.secondaryBtn} onPress={onDone}>
                <Text style={[S.secondaryText, {color: theme.primary}]}>Plus tard</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <PinPad
              {...titles[step]}
              error={error}
              resetKey={resetKey}
              disabled={busy}
              onComplete={handlePin}
            />
          )}
        </View>
      </View>
    </Modal>
  );
};

const S = StyleSheet.create({
  overlay: {flex: 1, justifyContent: 'flex-end', backgroundColor: 'transparent'},
  sheet: {
    backgroundColor: Neutral[0],
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingBottom: Spacing.xxl,
  },
  header: {flexDirection: 'row', justifyContent: 'flex-end', padding: Spacing.base},
  biometric: {alignItems: 'center', paddingHorizontal: Spacing.xl, paddingBottom: Spacing.base},
  biometricIcon: {width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center'},
  biometricTitle: {fontSize: 20, fontWeight: '700', color: Neutral[800], marginTop: Spacing.base},
  biometricText: {fontSize: 14, color: Neutral[500], textAlign: 'center', marginTop: 8, marginBottom: Spacing.lg},
  error: {fontSize: 13, color: '#C62828', textAlign: 'center', marginBottom: Spacing.md},
  primaryBtn: {
    alignSelf: 'stretch',
    height: 50,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {color: '#FFF', fontSize: 16, fontWeight: '700'},
  secondaryBtn: {paddingVertical: Spacing.md, marginTop: 4},
  secondaryText: {fontSize: 15, fontWeight: '600'},
});

export default AppLockSetupModal;
