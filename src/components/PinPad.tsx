import React, {useEffect, useState} from 'react';
import {View, Text, StyleSheet, TouchableOpacity} from 'react-native';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import {useTheme} from '../context/ThemeContext';
import {Neutral, Spacing} from '../theme/designSystem';
import {PIN_LENGTH} from '../services/AppLockService';

interface PinPadProps {
  title: string;
  subtitle?: string;
  error?: string | null;
  // Change pour vider la saisie (après une erreur ou une étape validée)
  resetKey?: number;
  disabled?: boolean;
  onComplete: (pin: string) => void;
  // Emplacement en bas à gauche du clavier (ex. bouton biométrique)
  leftAction?: React.ReactNode;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

// Saisie du code par pavé numérique : aucun clavier système n'est ouvert.
const PinPad: React.FC<PinPadProps> = ({title, subtitle, error, resetKey, disabled, onComplete, leftAction}) => {
  const {theme} = useTheme();
  const [pin, setPin] = useState('');

  useEffect(() => {
    setPin('');
  }, [resetKey]);

  const press = (digit: string) => {
    if (disabled || pin.length >= PIN_LENGTH) return;
    const next = pin + digit;
    setPin(next);
    if (next.length === PIN_LENGTH) onComplete(next);
  };

  const renderKey = (label: string) => (
    <TouchableOpacity
      key={label}
      style={[S.key, {backgroundColor: Neutral[100]}]}
      onPress={() => press(label)}
      disabled={disabled}
      activeOpacity={0.6}>
      <Text style={S.keyText}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={S.container}>
      <Text style={S.title}>{title}</Text>
      {subtitle ? <Text style={S.subtitle}>{subtitle}</Text> : null}
      <View style={S.dots}>
        {Array.from({length: PIN_LENGTH}).map((_, i) => (
          <View
            key={i}
            style={[
              S.dot,
              {borderColor: error ? '#C62828' : theme.primary},
              i < pin.length && {backgroundColor: error ? '#C62828' : theme.primary},
            ]}
          />
        ))}
      </View>
      <Text style={S.error}>{error || ' '}</Text>
      <View style={S.pad}>
        {KEYS.map(renderKey)}
        <View style={S.key}>{leftAction}</View>
        {renderKey('0')}
        <TouchableOpacity
          style={S.key}
          onPress={() => setPin(p => p.slice(0, -1))}
          disabled={disabled || pin.length === 0}
          accessibilityLabel="Effacer">
          <MaterialIcons name="backspace" size={26} color={pin.length === 0 ? Neutral[300] : Neutral[700]} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const S = StyleSheet.create({
  container: {alignItems: 'center', paddingHorizontal: Spacing.xl},
  title: {fontSize: 22, fontWeight: '700', color: Neutral[800], textAlign: 'center'},
  subtitle: {fontSize: 14, color: Neutral[500], marginTop: 6, textAlign: 'center'},
  dots: {flexDirection: 'row', gap: 14, marginTop: 28},
  dot: {width: 16, height: 16, borderRadius: 8, borderWidth: 2},
  error: {fontSize: 13, color: '#C62828', marginTop: 14, minHeight: 18, textAlign: 'center'},
  pad: {flexDirection: 'row', flexWrap: 'wrap', width: 3 * 84 + 2 * 14, gap: 14, marginTop: 10, justifyContent: 'center'},
  key: {width: 84, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center'},
  keyText: {fontSize: 26, fontWeight: '500', color: Neutral[800]},
});

export default PinPad;
