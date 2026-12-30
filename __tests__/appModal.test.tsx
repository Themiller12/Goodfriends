import React from 'react';
import {Modal, Text} from 'react-native';
import {act, create, ReactTestRenderer} from 'react-test-renderer';
import AppModal from '../src/components/AppModal';

jest.useFakeTimers();

describe('AppModal', () => {
  let tree: ReactTestRenderer;
  const render = (visible: boolean, onDismiss?: () => void) =>
    <AppModal visible={visible} animationType="slide" onDismiss={onDismiss}><Text>contenu</Text></AppModal>;
  const nativeModal = () => tree.root.findByType(Modal);

  afterEach(() => act(() => tree.unmount()));

  it('désactive les animations natives et garde le contenu monté jusqu’à la fin de l’animation de sortie', () => {
    const onDismiss = jest.fn();
    act(() => {tree = create(render(true, onDismiss));});
    act(() => {jest.advanceTimersByTime(500);});
    expect(nativeModal().props).toMatchObject({visible: true, transparent: true, animationType: 'none'});

    act(() => tree.update(render(false, onDismiss)));
    expect(nativeModal().props.visible).toBe(true);
    expect(tree.root.findAllByType(Text)).toHaveLength(1);

    act(() => {jest.advanceTimersByTime(500);});
    expect(nativeModal().props.visible).toBe(false);
    expect(tree.root.findAllByType(Text)).toHaveLength(0);
  });

  it('ne rend rien tant qu’elle n’a jamais été affichée', () => {
    act(() => {tree = create(render(false));});
    expect(nativeModal().props.visible).toBe(false);
    expect(tree.root.findAllByType(Text)).toHaveLength(0);
  });
});
