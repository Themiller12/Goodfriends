import React from 'react';
import {StyleProp, StyleSheet, TouchableOpacity, ViewStyle} from 'react-native';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import {Neutral} from '../theme/designSystem';

interface Props {
  onPress: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  // Place la croix dans le coin haut droit de la carte parente (position relative).
  corner?: boolean;
}

// Croix de fermeture commune à toutes les modales (bouton rond 40x40, fond clair).
const ModalCloseButton: React.FC<Props> = ({onPress, accessibilityLabel = 'Fermer', style, corner}) => (
  <TouchableOpacity accessibilityRole="button" accessibilityLabel={accessibilityLabel}
    hitSlop={{top: 4, bottom: 4, left: 4, right: 4}} style={[s.btn, corner && s.corner, style]} onPress={onPress}>
    <MaterialIcons name="close" size={22} color={Neutral[700]} />
  </TouchableOpacity>
);

const s = StyleSheet.create({
  btn: {width: 40, height: 40, borderRadius: 20, backgroundColor: Neutral[100], alignItems: 'center', justifyContent: 'center'},
    corner: {position: 'absolute', top: 10, right: 10, zIndex: 2},
});

export default ModalCloseButton;
