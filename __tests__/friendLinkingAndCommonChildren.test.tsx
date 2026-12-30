import React from 'react';
import {Text, TouchableOpacity} from 'react-native';
import {act, create, ReactTestRenderer} from 'react-test-renderer';
import CommonChildrenModal from '../src/components/CommonChildrenModal';
import {findLinkCandidates, phonesMatch} from '../src/utils/friendLinking';
import {
  SELF_CONTACT,
  applyCommonChildren,
  copyChild,
  findCommonChildCandidates,
  isSameChild,
  mergeChildren,
} from '../src/utils/commonChildren';
import {Child, Contact} from '../src/types';

jest.mock('react-native-vector-icons/MaterialIcons', () => 'MaterialIcons');
jest.mock('../src/components/AppModal', () => 'Modal');
jest.mock('../src/components/ModalCloseButton', () => 'ModalCloseButton');
jest.mock('../src/context/ThemeContext', () => ({useTheme: () => ({theme: {primary: '#123'}})}));

const contact = (patch: Partial<Contact>): Contact => ({
  id: 'c', firstName: 'Marie', lastName: 'Martin', relationships: [], children: [], professionsStudies: [], groupIds: [],
  createdAt: new Date('2026-01-01'), updatedAt: new Date('2026-01-01'), ...patch,
});
const child = (id: string, firstName: string, patch: Partial<Child> = {}): Child => ({id, firstName, ...patch});

describe('liaison d\'un utilisateur GoodFriends à un contact existant', () => {
  const marie = contact({id: 'c1', email: 'Marie@Mail.fr'});
  const others = [
    contact({id: 'c2', firstName: 'Paul', lastName: 'Durand', phone: '06 12 34 56 78'}),
    contact({id: 'c3', firstName: 'marie', lastName: 'MARTIN'}),
    contact({id: 'c4', firstName: 'Zoé', lastName: 'Lefèvre', goodfriendsUserId: 'zoe'}),
  ];

  it('reconnaît un e-mail, un téléphone sous un autre format ou un même nom (sans accent ni casse)', () => {
    const contacts = [marie, ...others];
    expect(findLinkCandidates(contacts, {email: 'marie@mail.fr'}).map(c => [c.contact.id, c.reasons])).toEqual([['c1', ['email']]]);
    expect(findLinkCandidates(contacts, {phone: '+33612345678'}).map(c => c.contact.id)).toEqual(['c2']);
    expect(findLinkCandidates(contacts, {firstName: 'Marie', lastName: 'Martin'}).map(c => c.contact.id)).toEqual(['c1', 'c3']);
  });

  it('place les correspondances sûres avant les simples homonymes et cumule les raisons', () => {
    const result = findLinkCandidates([others[1], marie], {firstName: 'Marie', lastName: 'Martin', email: 'marie@mail.fr'});
    expect(result.map(c => c.contact.id)).toEqual(['c1', 'c3']);
    expect(result[0].reasons).toEqual(['email', 'name']);
  });

  it('ignore les contacts déjà reliés, les e-mails masqués, les noms par défaut et les numéros trop courts', () => {
    const contacts = [...others, contact({id: 'c5', firstName: 'Prénom', lastName: 'Non renseigné', email: 'j***@d***.fr', phone: '12345'})];
    expect(findLinkCandidates(contacts, {firstName: 'Zoé', lastName: 'Lefèvre'})).toEqual([]);
    expect(findLinkCandidates(contacts, {firstName: 'Prénom', lastName: 'Non renseigné', email: 'j***@d***.fr', phone: '12345'})).toEqual([]);
    expect(phonesMatch('0612345678', '0612345679')).toBe(false);
  });

  it('accepte un nom saisi dans l\'ordre inverse', () => {
    expect(findLinkCandidates([marie], {firstName: 'Martin', lastName: 'Marie'}).map(c => c.contact.id)).toEqual(['c1']);
  });
});

describe('enfants en commun avec un conjoint', () => {
  it('compare le prénom puis la naissance quand elle est connue des deux côtés', () => {
    expect(isSameChild(child('a', 'Léa', {birthYear: 2018}), child('b', 'LEA', {dateOfBirth: new Date(2018, 4, 3)}))).toBe(true);
    expect(isSameChild(child('a', 'Léa', {birthYear: 2018}), child('b', 'Léa', {birthYear: 2020}))).toBe(false);
    expect(isSameChild(child('a', 'Léa'), child('b', 'Léa', {birthYear: 2020}))).toBe(true);
    expect(isSameChild(child('a', 'Léa'), child('b', 'Lou'))).toBe(false);
  });

  it('propose les enfants de chaque conjoint absents chez l\'autre, sans reproposer ceux déjà présents', () => {
    const own = [child('o1', 'Léa', {birthYear: 2018}), child('o2', 'Hugo', {birthYear: 2020})];
    const spouse = contact({id: 's', children: [child('s1', 'Léa', {birthYear: 2018}), child('s2', 'Inès', {birthYear: 2015})]});
    expect(findCommonChildCandidates(own, 'me', spouse).map(c => [c.child.firstName, c.owner, c.targetContactId])).toEqual([
      ['Hugo', 'self', 's'],
      ['Inès', 'spouse', 'me'],
    ]);
    expect(findCommonChildCandidates(own, undefined, spouse)[1].targetContactId).toBe(SELF_CONTACT);
    expect(findCommonChildCandidates([], 'me', contact({id: 's'}))).toEqual([]);
  });

  it('copie un enfant avec un nouvel identifiant et fusionne sans doublon', () => {
    const original = child('o1', 'Hugo', {birthYear: 2020, gifts: ['Puzzle']});
    const copy = copyChild(original);
    expect(copy.id).not.toBe('o1');
    expect(copy).toEqual({...original, id: copy.id});
    copy.gifts!.push('Livre');
    expect(original.gifts).toEqual(['Puzzle']);
    expect(mergeChildren([original], [copyChild(original), child('x', 'Inès')]).map(c => c.firstName)).toEqual(['Hugo', 'Inès']);
  });

  it('ajoute les enfants au conjoint une seule fois, sans écrire un contact inchangé', async () => {
    const hugo = child('o1', 'Hugo', {birthYear: 2020});
    const spouse = contact({id: 's', children: [child('s1', 'Léa')]});
    const untouched = contact({id: 'u', children: [hugo]});
    const save = jest.fn().mockResolvedValue(undefined);
    await applyCommonChildren(
      [{targetContactId: 's', child: copyChild(hugo)}, {targetContactId: 'u', child: copyChild(hugo)}, {targetContactId: 'missing', child: copyChild(hugo)}],
      [spouse, untouched],
      save,
    );
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].children.map((c: Child) => c.firstName)).toEqual(['Léa', 'Hugo']);
  });
});

describe('modale « enfants en commun »', () => {
  const candidates = [
    {child: child('o1', 'Hugo', {birthYear: 2020}), owner: 'self' as const, targetContactId: 's'},
    {child: child('s2', 'Inès', {birthYear: 2015}), owner: 'spouse' as const, targetContactId: 'me'},
  ];
  let tree: ReactTestRenderer;
  afterEach(async () => {if (tree) await act(async () => tree.unmount());});

  it('pose la question pour chaque enfant et ne renvoie que les enfants en commun', async () => {
    const onSubmit = jest.fn();
    await act(async () => {
      tree = create(<CommonChildrenModal visible ownerName="Paul" spouseName="Marie" candidates={candidates} onSubmit={onSubmit} onClose={jest.fn()} />);
    });
    const press = (label: string) => act(async () => tree.root.findByProps({accessibilityLabel: label}).props.onPress());
    const submit = () => tree.root.findByProps({accessibilityLabel: 'Valider les enfants en commun'});
    expect(submit().props.disabled).toBe(true);
    await press('Hugo : Oui, en commun');
    expect(submit().props.disabled).toBe(true);
    await press('Inès : Non');
    expect(submit().props.disabled).toBe(false);
    await act(async () => submit().props.onPress());
    expect(onSubmit).toHaveBeenCalledWith([candidates[0]]);
    const texts = tree.root.findAllByType(Text).map(node => [node.props.children].flat().join(''));
    expect(texts).toContain("Enfant de Paul — aussi l'enfant de Marie ?");
    expect(texts).toContain("Enfant de Marie — aussi l'enfant de Paul ?");
  });

  it('« Plus tard » ferme sans rien modifier', async () => {
    const onClose = jest.fn();
    const onSubmit = jest.fn();
    await act(async () => {
      tree = create(<CommonChildrenModal visible ownerName="Paul" spouseName="Marie" candidates={candidates} onSubmit={onSubmit} onClose={onClose} />);
    });
    await act(async () => tree.root.findByProps({accessibilityLabel: 'Plus tard'}).props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(tree.root.findAllByType(TouchableOpacity).length).toBeGreaterThan(0);
  });
});
