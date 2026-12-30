import React, {useEffect, useRef, useState} from 'react';
import {Animated, Easing, Modal, ModalProps, Platform, StyleSheet, useWindowDimensions} from 'react-native';

export interface AppModalProps extends ModalProps {
  // Couleur du fond assombri (fondu) affiché derrière le contenu.
  backdropColor?: string;
}

const DEFAULT_BACKDROP = 'rgba(0,0,0,0.5)';

// Le fond s'affiche en fondu ; le contenu glisse depuis le bas (animationType="slide")
// ou apparaît en zoom léger + opacité. La modale reste montée jusqu'à la fin de l'animation de sortie.
const AppModal: React.FC<AppModalProps> = ({
  visible = true,
  animationType = 'fade',
  backdropColor = DEFAULT_BACKDROP,
  children,
  onDismiss,
  // Le fond est géré ici : la modale native reste toujours transparente et sans animation.
  transparent: _transparent,
  statusBarTranslucent: _statusBarTranslucent,
  navigationBarTranslucent: _navigationBarTranslucent,
  ...rest
}) => {
  const {height} = useWindowDimensions();
  const progress = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  const shown = useRef(false);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const slide = animationType === 'slide';

  useEffect(() => {
    const duration = animationType === 'none' ? 0 : slide ? 280 : 200;
    if (visible) {
      shown.current = true;
      setMounted(true);
      Animated.timing(progress, {
        toValue: 1, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true,
      }).start();
      return;
    }
    if (!shown.current) return;
    Animated.timing(progress, {
      toValue: 0, duration: duration * 0.75, easing: Easing.in(Easing.cubic), useNativeDriver: true,
    }).start(({finished}) => {
      if (!finished) return;
      shown.current = false;
      setMounted(false);
      // onDismiss natif existe seulement sur iOS.
      if (Platform.OS !== 'ios') onDismissRef.current?.();
    });
    return () => progress.stopAnimation();
  }, [visible, animationType, slide, progress]);

  const contentStyle = slide
    ? {transform: [{translateY: progress.interpolate({inputRange: [0, 1], outputRange: [height, 0]})}]}
    : {opacity: progress, transform: [{scale: progress.interpolate({inputRange: [0, 1], outputRange: [0.92, 1]})}]};

  return (
    <Modal
      {...rest}
      visible={visible || mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onDismiss={Platform.OS === 'ios' ? onDismiss : undefined}>
      <Animated.View pointerEvents="none" style={[styles.backdrop, {backgroundColor: backdropColor, opacity: progress}]} />
      <Animated.View style={[styles.content, contentStyle]}>{children}</Animated.View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {...StyleSheet.absoluteFillObject},
  content: {flex: 1},
});

export default AppModal;
