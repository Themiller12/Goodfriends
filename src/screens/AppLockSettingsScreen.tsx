import React, {useCallback, useEffect, useState} from 'react';
import {View, Text, StyleSheet, ScrollView, Switch, TouchableOpacity} from 'react-native';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import {useFocusEffect} from '@react-navigation/native';
import {useTheme} from '../context/ThemeContext';
import ScreenHeader from '../components/ScreenHeader';
import Modal from '../components/AppModal';
import PinPad from '../components/PinPad';
import ModalCloseButton from '../components/ModalCloseButton';
import AppLockSetupModal from '../components/AppLockSetupModal';
import {Neutral, Spacing, Radius, Shadow, Typography} from '../theme/designSystem';
import AppLockService, {BiometricStatus, LOCK_DELAYS, LockConfig} from '../services/AppLockService';

interface Props {
  navigation: any;
}

const AppLockSettingsScreen: React.FC<Props> = ({navigation}) => {
  const {theme} = useTheme();
  const S = createStyles(theme);
  const [config, setConfig] = useState<LockConfig | null>(null);
  const [biometricStatus, setBiometricStatus] = useState<BiometricStatus>('unavailable');
  const [setupMode, setSetupMode] = useState<'create' | 'change' | null>(null);
  const [confirmDisable, setConfirmDisable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const refresh = useCallback(async () => {
    setConfig(await AppLockService.getConfig());
    setBiometricStatus(await AppLockService.getBiometricStatus());
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  useEffect(() => {
    if (confirmDisable) {
      setError(null);
      setResetKey(k => k + 1);
    }
  }, [confirmDisable]);

  const toggleLock = (value: boolean) => {
    if (value) setSetupMode('create');
    else setConfirmDisable(true);
  };

  const verifyForDisable = async (pin: string) => {
    const lockout = await AppLockService.getLockoutSeconds();
    if (lockout > 0) {
      setError(`Trop d'essais. Réessayez dans ${lockout} s.`);
    } else if (await AppLockService.verifyPin(pin)) {
      await AppLockService.disable();
      setConfirmDisable(false);
      refresh();
      return;
    } else {
      setError('Code incorrect');
    }
    setResetKey(k => k + 1);
  };

  const toggleBiometric = async (value: boolean) => {
    if (value) {
      const result = await AppLockService.authenticateBiometric('Activer le déverrouillage biométrique');
      if (result !== 'success') return;
    }
    await AppLockService.setBiometric(value);
    refresh();
  };

  const closeSetup = () => {
    setSetupMode(null);
    refresh();
  };

  const enabled = !!config?.enabled;
  const biometricLabel =
    biometricStatus === 'available'
      ? 'Utiliser votre empreinte ou la reconnaissance faciale'
      : biometricStatus === 'none_enrolled'
        ? 'Aucune empreinte ni visage enregistré sur ce téléphone'
        : 'Non disponible sur cet appareil';

  return (
    <View style={S.container}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <ScreenHeader title="Verrouillage" subtitle="Code, empreinte ou visage" onBack={() => navigation.goBack()} />

        <View style={S.card}>
          <View style={S.row}>
            <View style={[S.iconBox, {backgroundColor: '#FFEBEE'}]}>
              <MaterialIcons name="lock" size={22} color="#C62828" />
            </View>
            <View style={S.rowText}>
              <Text style={S.rowTitle}>Verrouiller l'application</Text>
              <Text style={S.rowSub}>Demander un code à l'ouverture</Text>
            </View>
            <Switch
              value={enabled}
              onValueChange={toggleLock}
              trackColor={{false: Neutral[200], true: theme.primary + '88'}}
              thumbColor={enabled ? theme.primary : Neutral[0]}
            />
          </View>

          {enabled && (
            <>
              <View style={[S.row, S.rowBorder]}>
                <View style={[S.iconBox, {backgroundColor: '#E3F2FD'}]}>
                  <MaterialIcons name="fingerprint" size={22} color="#1565C0" />
                </View>
                <View style={S.rowText}>
                  <Text style={S.rowTitle}>Empreinte / visage</Text>
                  <Text style={S.rowSub}>{biometricLabel}</Text>
                </View>
                <Switch
                  value={!!config?.biometric}
                  disabled={biometricStatus !== 'available'}
                  onValueChange={toggleBiometric}
                  trackColor={{false: Neutral[200], true: theme.primary + '88'}}
                  thumbColor={config?.biometric ? theme.primary : Neutral[0]}
                />
              </View>

              <TouchableOpacity style={[S.row, S.rowBorder]} onPress={() => setSetupMode('change')} activeOpacity={0.7}>
                <View style={[S.iconBox, {backgroundColor: '#E8F5E9'}]}>
                  <MaterialIcons name="dialpad" size={22} color="#2E7D32" />
                </View>
                <View style={S.rowText}>
                  <Text style={S.rowTitle}>Changer le code</Text>
                </View>
                <MaterialIcons name="chevron-right" size={22} color={Neutral[300]} />
              </TouchableOpacity>

              <View style={[S.delayBlock, S.rowBorder]}>
                <Text style={S.rowTitle}>Verrouiller après</Text>
                <Text style={S.rowSub}>Délai passé hors de l'application avant de redemander le code</Text>
                <View style={S.chips}>
                  {LOCK_DELAYS.map(option => {
                    const selected = config?.delayMs === option.ms;
                    return (
                      <TouchableOpacity
                        key={option.ms}
                        style={[S.chip, selected && {backgroundColor: theme.primary, borderColor: theme.primary}]}
                        onPress={async () => {
                          await AppLockService.setDelay(option.ms);
                          refresh();
                        }}>
                        <Text style={[S.chipText, selected && {color: '#FFF'}]}>{option.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </>
          )}
        </View>

        <Text style={S.note}>
          Le verrouillage est facultatif. Si vous oubliez votre code, vous devrez vous déconnecter puis vous reconnecter.
        </Text>
      </ScrollView>

      <AppLockSetupModal
        visible={setupMode !== null}
        mode={setupMode ?? 'create'}
        onClose={closeSetup}
        onDone={closeSetup}
      />

      <Modal visible={confirmDisable} transparent animationType="slide" onRequestClose={() => setConfirmDisable(false)}>
        <View style={S.overlay}>
          <View style={S.sheet}>
            <View style={S.sheetHeader}>
              <ModalCloseButton onPress={() => setConfirmDisable(false)} />
            </View>
            <PinPad
              title="Désactiver le verrouillage"
              subtitle="Saisissez votre code pour confirmer"
              error={error}
              resetKey={resetKey}
              onComplete={verifyForDisable}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (theme: any) =>
  StyleSheet.create({
    container: {flex: 1, backgroundColor: theme.background},
    card: {
      backgroundColor: Neutral[0],
      borderRadius: Radius.lg,
      marginTop: Spacing.base,
      marginHorizontal: Spacing.base,
      overflow: 'hidden',
      ...Shadow.sm,
    },
    row: {flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: Spacing.base},
    rowBorder: {borderTopWidth: 1, borderTopColor: Neutral[100]},
    iconBox: {width: 44, height: 44, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', marginRight: Spacing.md},
    rowText: {flex: 1, marginRight: Spacing.sm},
    rowTitle: {...Typography.titleSm, color: Neutral[800], marginBottom: 2},
    rowSub: {...Typography.bodySm, color: Neutral[500]},
    delayBlock: {padding: Spacing.base},
    chips: {flexDirection: 'row', gap: 8, marginTop: Spacing.md},
    chip: {
      paddingVertical: 8,
      paddingHorizontal: 16,
      borderRadius: Radius.full,
      borderWidth: 1.5,
      borderColor: Neutral[200],
    },
    chipText: {fontSize: 14, fontWeight: '600', color: Neutral[700]},
    note: {...Typography.bodySm, color: Neutral[500], textAlign: 'center', margin: Spacing.xl},
    overlay: {flex: 1, justifyContent: 'flex-end', backgroundColor: 'transparent'},
    sheet: {
      backgroundColor: Neutral[0],
      borderTopLeftRadius: Radius.xl,
      borderTopRightRadius: Radius.xl,
      paddingBottom: Spacing.xxl,
    },
    sheetHeader: {flexDirection: 'row', justifyContent: 'flex-end', padding: Spacing.base},
  });

export default AppLockSettingsScreen;
