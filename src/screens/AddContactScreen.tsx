import React, {useState, useEffect, useMemo, useRef, useDeferredValue} from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  FlatList,
  Image,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import Modal from '../components/AppModal';
import ModalCloseButton from '../components/ModalCloseButton';
import Contacts, {Contact as PhoneContact} from 'react-native-contacts';
import {launchImageLibrary} from 'react-native-image-picker';
import {useTheme} from '../context/ThemeContext';
import ScreenHeader from '../components/ScreenHeader';
import LoadingView from '../components/LoadingView';
import {Neutral, Spacing, Radius, Shadow, Typography} from '../theme/designSystem';
import ContactService from '../services/ContactService';
import StorageService from '../services/StorageService';
import NotificationService from '../services/NotificationService';
import RelationsEditor, {RelationsValue} from '../components/RelationsEditor';
import {applyCommonChildren} from '../utils/commonChildren';
import BirthInformationInput from '../components/BirthInformationInput';
import {createBirthDraft, resolveBirthInformation} from '../utils/birthInformation';
import {
  getCachedPhoneIndex,
  isPhoneIndexFresh,
  loadPhoneContactIndex,
  searchPhoneContacts,
  phoneContactBirthDraft,
  IndexedPhoneContact,
} from '../utils/phoneContacts';

// Au-delà, le répertoire est relu à l'ouverture de la modale (la liste en mémoire reste affichée entre-temps)
const PHONE_INDEX_MAX_AGE_MS = 60_000;
import {ContactGroup, GroupType, Contact} from '../types';

interface AddContactScreenProps {
  navigation: any;
}

const AddContactScreen: React.FC<AddContactScreenProps> = ({navigation}) => {
  const {theme} = useTheme();
  const S = useMemo(() => styles(theme), [theme]);
  const {height: windowHeight} = useWindowDimensions();
  // Champs de base
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [birthInfo, setBirthInfo] = useState(() => createBirthDraft());
  const [profession, setProfession] = useState('');
  const [notes, setNotes] = useState('');
  const [photoUri, setPhotoUri] = useState<string | undefined>(undefined);
  
  // Groupes
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupType, setNewGroupType] = useState<GroupType>(GroupType.OTHER);
  const [showGroupPickerModal, setShowGroupPickerModal] = useState(false);
  const [showGroupTypePickerModal, setShowGroupTypePickerModal] = useState(false);
  
  // Enfants, famille et relations
  const [allContacts, setAllContacts] = useState<Contact[]>([]);
  const [relations, setRelations] = useState<RelationsValue>({
    children: [],
    familyMembers: [],
    relationships: [],
  });
  
  // Import contact
  const [showContactPickerModal, setShowContactPickerModal] = useState(false);
  const [phoneContactIndex, setPhoneContactIndex] = useState<IndexedPhoneContact[]>([]);
  const [contactSearchQuery, setContactSearchQuery] = useState('');
  const [loadingPhoneContacts, setLoadingPhoneContacts] = useState(false);
  // Liste déjà affichée (cache) pendant que le répertoire est relu en arrière-plan
  const [refreshingPhoneContacts, setRefreshingPhoneContacts] = useState(false);
  const [phoneContactsError, setPhoneContactsError] = useState(false);
  const importRequestId = useRef(0);
  const deferredContactQuery = useDeferredValue(contactSearchQuery);
  
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const pendingImport = importRequestId;
    loadGroups();
    loadAllContacts();
    preloadPhoneContacts();
    return () => {pendingImport.current++;};
  }, []);

  // Si l'accès au répertoire est déjà accordé, la lecture (longue sur un gros répertoire) démarre avant l'ouverture de la modale
  const preloadPhoneContacts = async () => {
    try {
      const permission = await Contacts.checkPermission();
      if ((permission === 'authorized' || permission === 'limited') && !getCachedPhoneIndex()) {
        await loadPhoneContactIndex(() => Contacts.getAllWithoutPhotos());
      }
    } catch {}
  };

  const loadGroups = async () => {
    const loadedGroups = await StorageService.getGroups();
    setGroups(loadedGroups);
  };

  const loadAllContacts = async () => {
    const contacts = await StorageService.getContacts();
    setAllContacts(contacts);
  };

  const handleQuickCreateGroup = async () => {
    if (!newGroupName) {
      Alert.alert('Erreur', 'Le nom du groupe est obligatoire');
      return;
    }

    try {
      const newGroup = await ContactService.createGroup({
        name: newGroupName,
        type: newGroupType,
      });
      
      setShowGroupModal(false);
      setNewGroupName('');
      setNewGroupType(GroupType.OTHER);
      
      await loadGroups();
      setSelectedGroupId(newGroup.id);
      
      Alert.alert('Succès', 'Groupe créé avec succès');
    } catch (error: any) {
      Alert.alert('Erreur', error.message);
    }
  };

  const handleSave = async () => {
    if (!firstName || !lastName) {
      Alert.alert('Erreur', 'Le prénom et le nom sont obligatoires');
      return;
    }

    setLoading(true);
    try {
      const birth = resolveBirthInformation(birthInfo);
      const contact = await ContactService.createContact({
        firstName,
        lastName,
        email,
        phone,
        ...birth,
        profession,
        notes,
        photo: photoUri,
        groupIds: selectedGroupId ? [selectedGroupId] : [],
      });

      // La création (POST) ignore enfants, famille et relations : on les enregistre via la mise à jour
      const hasRelations =
        relations.children.length > 0 ||
        relations.familyMembers.length > 0 ||
        relations.relationships.length > 0;
      if (hasRelations) {
        await StorageService.updateContact({
          ...contact,
          children: relations.children,
          familyMembers: relations.familyMembers,
          relationships: relations.relationships,
          updatedAt: new Date(),
        });
        // Enfants en commun avec un conjoint : ajoutés au conjoint une fois le contact créé (sans doublon)
        if (relations.commonChildren?.length) {
          await applyCommonChildren(relations.commonChildren, await StorageService.getContacts(), saved => StorageService.updateContact(saved));
        }
      }

      // Planifier les notifications d'anniversaire avant l'alerte : l'overlay d'enregistrement
      // ne doit pas disparaître après le retour (flash de l'écran de saisie pendant la transition).
      try {
        const allContacts = await StorageService.getContacts();
        const newContact = allContacts.find(c => c.id === contact.id);
        if (newContact) {
          await NotificationService.scheduleBirthdayNotificationsForContact(newContact);
        }
      } catch (notificationError) {
        console.error('[AddContact] Planification des anniversaires impossible:', notificationError);
      }

      Alert.alert('Succès', 'Contact créé avec succès', [
        {text: 'OK', onPress: () => navigation.goBack()},
      ]);
    } catch (error: any) {
      Alert.alert('Erreur', error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectPhoto = () => {
    launchImageLibrary(
      {
        mediaType: 'photo',
        quality: 0.8,
        maxWidth: 800,
        maxHeight: 800,
      },
      (response) => {
        if (response.didCancel) {
          return;
        }
        if (response.errorCode) {
          Alert.alert('Erreur', 'Impossible de charger la photo');
          return;
        }
        if (response.assets && response.assets[0]) {
          setPhotoUri(response.assets[0].uri);
        }
      },
    );
  };

  const requestContactsPermission = async () => {
    try {
      const permission = await Contacts.requestPermission();
      return permission === 'authorized' || permission === 'limited';
    } catch (err) {
      console.warn(err);
      return false;
    }
  };

  const handleImportContact = async () => {
    const requestId = ++importRequestId.current;
    const cached = getCachedPhoneIndex();
    setShowContactPickerModal(true);
    setPhoneContactsError(false);
    setContactSearchQuery('');
    if (cached) {
      setPhoneContactIndex(cached);
      setLoadingPhoneContacts(false);
      setRefreshingPhoneContacts(!isPhoneIndexFresh(PHONE_INDEX_MAX_AGE_MS));
    } else {
      setLoadingPhoneContacts(true);
    }
    try {
      const hasPermission = await requestContactsPermission();
      if (requestId !== importRequestId.current) return;
      if (!hasPermission) {
        setShowContactPickerModal(false);
        Alert.alert('Permission refusée', 'Impossible d\'accéder aux contacts du téléphone');
        return;
      }
      if (cached && isPhoneIndexFresh(PHONE_INDEX_MAX_AGE_MS)) return;
      const index = await loadPhoneContactIndex(() => Contacts.getAllWithoutPhotos());
      if (requestId === importRequestId.current) setPhoneContactIndex(index);
    } catch (error) {
      console.error('Error loading contacts:', error);
      if (requestId === importRequestId.current && !cached) setPhoneContactsError(true);
    } finally {
      if (requestId === importRequestId.current) {
        setLoadingPhoneContacts(false);
        setRefreshingPhoneContacts(false);
      }
    }
  };

  const closePhoneContactPicker = () => {
    importRequestId.current++;
    setShowContactPickerModal(false);
    setLoadingPhoneContacts(false);
    setRefreshingPhoneContacts(false);
    setContactSearchQuery('');
  };

  const handleSelectPhoneContact = (contact: PhoneContact) => {
    setFirstName(contact.givenName || '');
    setLastName(contact.familyName || '');
    setEmail(contact.emailAddresses[0]?.email || '');
    setPhone(contact.phoneNumbers[0]?.number || '');
    const birth = phoneContactBirthDraft(contact);
    setBirthInfo(birth);
    closePhoneContactPicker();
    Alert.alert('Contact importé', contact.birthday && !birth.dateOfBirth
      ? "La date de naissance complète n'est pas connue. Complétez-la si nécessaire avant d'enregistrer."
      : "Vous pouvez modifier les informations avant de l'enregistrer.");
  };

  const filteredPhoneContacts = useMemo(() => searchPhoneContacts(phoneContactIndex, deferredContactQuery), [phoneContactIndex, deferredContactQuery]);

  return (
    <View style={S.root}>
      {/* ── Header ── */}
      <ScreenHeader title="Nouveau contact" onBack={() => navigation.goBack()} />

      <ScrollView style={S.scroll} contentContainerStyle={S.content} keyboardShouldPersistTaps="handled">

        {/* ── Raccourcis import ── */}
        <View style={S.quickActions}>
          <TouchableOpacity accessibilityLabel="Importer des contacts du téléphone" style={S.quickActionBtn} onPress={handleImportContact}>
            <MaterialIcons name="phone-android" size={22} color={theme.primary} />
            <Text style={[S.quickActionText, {color: theme.primary}]}>Importer des contacts</Text>
          </TouchableOpacity>
          <View style={S.quickActionDivider} />
          <TouchableOpacity style={S.quickActionBtn} onPress={() => navigation.navigate('SearchUsers')}>
            <MaterialIcons name="group" size={22} color={theme.primary} />
            <Text style={[S.quickActionText, {color: theme.primary}]}>Rechercher sur Goodfriends</Text>
          </TouchableOpacity>
        </View>

        {/* Prénom */}
        <Text style={S.label}>Prénom *</Text>
        <TextInput
          style={S.input}
          placeholder="Prénom"
          placeholderTextColor={Neutral[400]}
          value={firstName}
          onChangeText={setFirstName}
          autoCapitalize="words"
        />

        {/* Nom */}
        <Text style={S.label}>Nom *</Text>
        <TextInput
          style={S.input}
          placeholder="Nom"
          value={lastName}
          onChangeText={setLastName}
          autoCapitalize="words"
        />

        <BirthInformationInput value={birthInfo} onChange={setBirthInfo} />

        {/* Enfants, Famille, Relations */}
        <RelationsEditor
          value={relations}
          onChange={setRelations}
          allContacts={allContacts}
          ownerName={firstName}
        />

        {/* Profession */}
        <Text style={S.label}>Profession</Text>
        <TextInput
          style={S.input}
          placeholder="Profession"
          value={profession}
          onChangeText={setProfession}
        />

        {/* Groupe */}
        <View style={S.groupRow}>
          <View style={S.groupLabelContainer}>
            <Text style={S.label}>Groupe</Text>
            <TouchableOpacity
              style={S.addGroupButton}
              onPress={() => setShowGroupModal(true)}>
              <Text style={S.addGroupButtonText}>+ Nouveau</Text>
            </TouchableOpacity>
          </View>
        </View>
        <TouchableOpacity
          style={S.groupSelector}
          onPress={() => setShowGroupPickerModal(true)}>
          <Text style={S.groupSelectorText}>
            {selectedGroupId
              ? groups.find(g => g.id === selectedGroupId)?.name || 'Aucun groupe'
              : 'Aucun groupe'}
          </Text>
          <Text style={S.groupSelectorIcon}>▼</Text>
        </TouchableOpacity>

        {/* Notes */}
        <Text style={S.label}>Notes</Text>
        <TextInput
          style={[S.input, S.textArea]}
          placeholder="Notes sur cette personne..."
          value={notes}
          onChangeText={setNotes}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
        />

        {/* Téléphone */}
        <Text style={S.label}>Téléphone</Text>
        <TextInput
          style={S.input}
          placeholder="+33 6 12 34 56 78"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
        />

        {/* Email */}
        <Text style={S.label}>Email</Text>
        <TextInput
          style={S.input}
          placeholder="email@example.com"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />

        {/* Photo */}
        <Text style={S.label}>Photo</Text>
        <TouchableOpacity
          style={S.photoButton}
          onPress={handleSelectPhoto}>
          {photoUri ? (
            <Image source={{uri: photoUri}} style={S.photoPreview} />
          ) : (
            <View style={{flexDirection:'row', alignItems:'center', gap:8}}>
              <MaterialIcons name="photo-camera" size={22} color={theme.primary} />
              <Text style={S.photoButtonText}>Ajouter une photo</Text>
            </View>
          )}
        </TouchableOpacity>

        {/* Boutons */}
        <View style={S.buttonContainer}>
          <TouchableOpacity
            style={[S.button, S.cancelButton]}
            onPress={() => navigation.goBack()}>
            <Text style={S.cancelButtonText}>Annuler</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[S.button, S.saveButton, loading && S.buttonDisabled]}
            onPress={handleSave}
            disabled={loading}>
            <Text style={S.saveButtonText}>
              {loading ? 'Enregistrement...' : 'Enregistrer'}
            </Text>
          </TouchableOpacity>
        </View>

      {/* Modal Nouveau groupe */}
      <Modal
        animationType="fade"
        transparent={true}
        statusBarTranslucent={true}
        visible={showGroupModal}
        onRequestClose={() => setShowGroupModal(false)}>
        <View style={S.modalContainer}>
          <View style={S.modalContent}>
            <ModalCloseButton corner accessibilityLabel="Fermer" onPress={() => setShowGroupModal(false)} />
            <Text style={S.modalTitle}>Nouveau groupe</Text>

            <Text style={S.modalLabel}>Nom du groupe *</Text>
            <TextInput
              style={S.modalInput}
              placeholder="Famille, Amis, Collègues..."
              value={newGroupName}
              onChangeText={setNewGroupName}
            />

            <Text style={S.modalLabel}>Type</Text>
            <TouchableOpacity
              style={S.groupSelector}
              onPress={() => setShowGroupTypePickerModal(true)}>
              <Text style={S.groupSelectorText}>
                {newGroupType === GroupType.FAMILY ? 'Famille' :
                 newGroupType === GroupType.FRIENDS ? 'Amis' :
                 newGroupType === GroupType.WORK ? 'Travail' : 'Autre'}
              </Text>
              <Text style={S.groupSelectorIcon}>▼</Text>
            </TouchableOpacity>

            <View style={S.modalButtons}>
              <TouchableOpacity
                style={[S.modalButton, S.modalCancelButton]}
                onPress={() => setShowGroupModal(false)}>
                <Text style={S.modalCancelButtonText}>Annuler</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[S.modalButton, S.modalSaveButton]}
                onPress={handleQuickCreateGroup}>
                <Text style={S.modalSaveButtonText}>Créer</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Importer Contact : hauteur fixe (indépendante du clavier) pour éviter tout clignotement à la fermeture du clavier */}
      <Modal
        animationType="slide"
        transparent={true}
        statusBarTranslucent={true}
        visible={showContactPickerModal}
        onRequestClose={closePhoneContactPicker}>
        <View style={[S.phonePickerContainer, {paddingTop: Math.round(windowHeight * 0.08)}]}>
          <View style={[S.modalContent, S.phonePickerContent, {height: Math.round(windowHeight * 0.8)}]}>
            <View style={S.phonePickerHeader}>
              <Text style={[S.modalTitle, {flex: 1, marginBottom: 0, textAlign: 'left', paddingHorizontal: 0}]}>Importer un contact</Text>
              <ModalCloseButton accessibilityLabel="Fermer la recherche de contacts" onPress={closePhoneContactPicker} />
            </View>
            <View style={S.phoneSearch}>
              <MaterialIcons name="search" size={22} color={theme.primary} />
              <TextInput
                accessibilityLabel="Rechercher un contact du téléphone"
                style={S.phoneSearchInput}
                placeholder="Nom, téléphone ou email"
                placeholderTextColor={Neutral[500]}
                value={contactSearchQuery}
                onChangeText={setContactSearchQuery}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {!!contactSearchQuery && <TouchableOpacity accessibilityLabel="Effacer la recherche" onPress={() => setContactSearchQuery('')}>
                <MaterialIcons name="close" size={20} color={Neutral[600]} />
              </TouchableOpacity>}
            </View>
            {loadingPhoneContacts ? <LoadingView label="Chargement des contacts du téléphone…" />
              : phoneContactsError ? <View style={{flex: 1, justifyContent: 'center'}}>
                <Text style={S.emptyText}>Impossible de charger les contacts.</Text>
                <TouchableOpacity onPress={handleImportContact}><Text style={[S.emptyText, {color: theme.primary}]}>Réessayer</Text></TouchableOpacity>
              </View> : <>
            <View style={S.phoneCountRow}>
              <Text style={S.phoneResultCount}>{filteredPhoneContacts.length} contact{filteredPhoneContacts.length > 1 ? 's' : ''}</Text>
              {refreshingPhoneContacts && <ActivityIndicator size="small" color={theme.primary} accessibilityLabel="Actualisation des contacts" />}
            </View>
            <FlatList
              data={filteredPhoneContacts}
              keyExtractor={item => item.contact.recordID}
              style={S.phoneContactList}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              initialNumToRender={15}
              maxToRenderPerBatch={15}
              windowSize={7}
              getItemLayout={(_data, index) => ({length: 86, offset: 86 * index, index})}
              renderItem={({item}) => (
                <TouchableOpacity
                  style={S.phoneContactItem}
                  accessibilityLabel={`Importer ${item.name}`}
                  onPress={() => handleSelectPhoneContact(item.contact)}>
                  <View style={[S.phoneContactAvatar, {backgroundColor: theme.primary + '18'}]}>
                    <Text style={{color: theme.primary, fontWeight: '700'}}>{item.name.slice(0, 2).toUpperCase()}</Text>
                  </View>
                  <View style={{flex: 1}}>
                    <Text style={S.phoneContactName} numberOfLines={1}>{item.name}</Text>
                    {!!item.detail && <Text style={S.phoneContactPhone} numberOfLines={1}>{item.detail}</Text>}
                  </View>
                  <MaterialIcons name="chevron-right" size={22} color={Neutral[500]} />
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                <Text style={S.emptyText}>{contactSearchQuery ? 'Aucun contact ne correspond à la recherche.' : 'Aucun contact dans le répertoire accessible.'}</Text>
              }
            />
            </>}
            <TouchableOpacity
              style={[S.modalButton, S.modalCancelButton, {flex: 0}]}
              onPress={closePhoneContactPicker}>
              <Text style={S.modalCancelButtonText}>Annuler</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal Sélectionner Groupe */}
      <Modal
        animationType="fade"
        transparent={true}
        statusBarTranslucent={true}
        visible={showGroupPickerModal}
        onRequestClose={() => setShowGroupPickerModal(false)}>
        <View style={S.modalContainer}>
          <View style={S.modalContent}>
            <ModalCloseButton corner accessibilityLabel="Fermer" onPress={() => setShowGroupPickerModal(false)} />
            <Text style={S.modalTitle}>Sélectionner un groupe</Text>

            <TouchableOpacity
              style={S.groupPickerOption}
              onPress={() => {
                setSelectedGroupId('');
                setShowGroupPickerModal(false);
              }}>
              <Text style={S.groupPickerOptionText}>Aucun groupe</Text>
            </TouchableOpacity>

            <ScrollView style={S.groupPickerList}>
              {groups.map((group) => (
                <TouchableOpacity
                  key={group.id}
                  style={[
                    S.groupPickerOption,
                    selectedGroupId === group.id && S.groupPickerOptionSelected
                  ]}
                  onPress={() => {
                    setSelectedGroupId(group.id);
                    setShowGroupPickerModal(false);
                  }}>
                  <Text style={[
                    S.groupPickerOptionText,
                    selectedGroupId === group.id && S.groupPickerOptionTextSelected
                  ]}>
                    {group.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <TouchableOpacity
              style={[S.modalButton, S.modalCancelButton]}
              onPress={() => setShowGroupPickerModal(false)}>
              <Text style={S.modalCancelButtonText}>Annuler</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal Sélectionner Type de Groupe */}
      <Modal
        animationType="fade"
        transparent={true}
        statusBarTranslucent={true}
        visible={showGroupTypePickerModal}
        onRequestClose={() => setShowGroupTypePickerModal(false)}>
        <View style={S.modalContainer}>
          <View style={S.modalContent}>
            <ModalCloseButton corner accessibilityLabel="Fermer" onPress={() => setShowGroupTypePickerModal(false)} />
            <Text style={S.modalTitle}>Type de groupe</Text>

            {[
              {type: GroupType.FAMILY, label: 'Famille'},
              {type: GroupType.FRIENDS, label: 'Amis'},
              {type: GroupType.WORK, label: 'Travail'},
              {type: GroupType.OTHER, label: 'Autre'},
            ].map(({type, label}) => (
              <TouchableOpacity
                key={type}
                style={[
                  S.groupPickerOption,
                  newGroupType === type && S.groupPickerOptionSelected
                ]}
                onPress={() => {
                  setNewGroupType(type);
                  setShowGroupTypePickerModal(false);
                }}>
                <Text style={[
                  S.groupPickerOptionText,
                  newGroupType === type && S.groupPickerOptionTextSelected
                ]}>{label}</Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity
              style={[S.modalButton, S.modalCancelButton]}
              onPress={() => setShowGroupTypePickerModal(false)}>
              <Text style={S.modalCancelButtonText}>Annuler</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
    {loading && <LoadingView overlay label="Enregistrement…" />}
    </View>
  );
};

const styles = (theme: any) => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.background,
  },
  // ── Header ──
  header: {
    backgroundColor: theme.primary,
    paddingTop: 52,
    paddingBottom: 20,
    paddingHorizontal: Spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomLeftRadius: Radius.xxl,
    borderBottomRightRadius: Radius.xxl,
    ...Shadow.md,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.22)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.md,
  },
  headerContent: {
    flex: 1,
  },
  title: {
    ...Typography.title,
    color: '#FFF',
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.22)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickActions: {
    flexDirection: 'row',
    backgroundColor: '#FFF',
    borderRadius: Radius.lg,
    marginBottom: Spacing.xl,
    overflow: 'hidden',
    ...Shadow.sm,
  },
  quickActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 10,
  },
  quickActionText: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  quickActionDivider: {
    width: 1,
    backgroundColor: Neutral[100],
    marginVertical: 10,
  },
  // ── Scroll & form ──
  scroll: {
    flex: 1,
  },
  content: {
    padding: Spacing.base,
    paddingTop: Spacing.xl,
    paddingBottom: 40,
  },
  label: {
    ...Typography.label,
    color: Neutral[600],
    marginBottom: 5,
    marginTop: Spacing.base,
    fontWeight: '600',
  },
  input: {
    backgroundColor: Neutral[0],
    padding: Spacing.base,
    borderRadius: Radius.md,
    ...Typography.body,
    color: Neutral[800],
    borderWidth: 1,
    borderColor: Neutral[200],
  },
  textArea: {
    height: 100,
    paddingTop: Spacing.base,
    textAlignVertical: 'top',
  },
  dateButton: {
    backgroundColor: Neutral[0],
    padding: Spacing.base,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Neutral[200],
  },
  dateButtonText: {
    ...Typography.body,
    color: Neutral[700],
  },
  section: {
    backgroundColor: Neutral[0],
    borderRadius: Radius.lg,
    padding: Spacing.base,
    marginTop: Spacing.base,
    ...Shadow.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  sectionTitle: {
    ...Typography.titleSm,
    color: Neutral[800],
  },
  addButton: {
    backgroundColor: theme.primary,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radius.sm,
  },
  addButtonText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  item: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.sm,
    backgroundColor: Neutral[50],
    borderRadius: Radius.md,
    marginBottom: 6,
  },
  itemContent: {
    flex: 1,
  },
  itemType: {
    fontSize: 11,
    color: theme.primary,
    fontWeight: '700',
    marginBottom: 3,
    textTransform: 'uppercase',
  },
  itemName: {
    ...Typography.titleSm,
    color: Neutral[800],
    marginBottom: 2,
  },
  itemDetail: {
    ...Typography.bodyMd,
    color: Neutral[500],
  },
  itemNotes: {
    fontSize: 12,
    color: Neutral[400],
    fontStyle: 'italic',
    marginTop: 3,
  },
  deleteButton: {
    padding: 6,
  },
  deleteButtonText: {
    fontSize: 20,
    color: '#EF5350',
  },
  emptyText: {
    fontSize: 13,
    color: Neutral[400],
    textAlign: 'center',
    fontStyle: 'italic',
    paddingVertical: Spacing.sm,
  },
  groupRow: {
    marginTop: Spacing.base,
  },
  groupLabelContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
  },
  addGroupButton: {
    backgroundColor: theme.primary,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radius.sm,
  },
  addGroupButtonText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  groupSelector: {
    backgroundColor: Neutral[0],
    padding: Spacing.base,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Neutral[200],
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  groupSelectorText: {
    ...Typography.body,
    color: Neutral[700],
    flex: 1,
  },
  groupSelectorIcon: {
    fontSize: 12,
    color: Neutral[500],
  },
  photoButton: {
    backgroundColor: Neutral[100],
    padding: Spacing.base,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.base,
    minHeight: 120,
    borderWidth: 1,
    borderColor: Neutral[200],
    borderStyle: 'dashed',
  },
  photoButtonText: {
    color: Neutral[500],
    ...Typography.body,
  },
  photoPreview: {
    width: 100,
    height: 100,
    borderRadius: 50,
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.xl,
    marginBottom: Spacing.base,
  },
  button: {
    flex: 1,
    padding: Spacing.base,
    borderRadius: Radius.md,
    alignItems: 'center',
  },
  cancelButton: {
    backgroundColor: Neutral[0],
    borderWidth: 1,
    borderColor: Neutral[200],
  },
  cancelButtonText: {
    color: Neutral[600],
    ...Typography.body,
    fontWeight: '700',
  },
  saveButton: {
    backgroundColor: theme.primary,
    ...Shadow.sm,
  },
  saveButtonText: {
    color: '#FFF',
    ...Typography.body,
    fontWeight: '700',
  },
  buttonDisabled: {
    backgroundColor: Neutral[300],
  },
  // ── Modales ──
  modalContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    ...StyleSheet.absoluteFillObject,
  },
  phonePickerContainer: {
    flex: 1,
    justifyContent: 'flex-start',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: Neutral[0],
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    width: '90%',
    maxWidth: 500,
    maxHeight: '80%',
    ...Shadow.md,
  },
  modalTitle: {
    ...Typography.titleMd,
    color: Neutral[800],
    marginBottom: Spacing.base,
    paddingHorizontal: 28,
    textAlign: 'center',
  },
  modalLabel: {
    ...Typography.label,
    color: Neutral[500],
    marginBottom: 5,
    marginTop: Spacing.sm,
    fontWeight: '600',
  },
  modalInput: {
    backgroundColor: Neutral[50],
    padding: Spacing.base,
    borderRadius: Radius.md,
    ...Typography.body,
    color: Neutral[800],
    borderWidth: 1,
    borderColor: Neutral[200],
  },
  modalButtons: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.base,
  },
  modalButton: {
    flex: 1,
    padding: Spacing.base,
    borderRadius: Radius.md,
    alignItems: 'center',
  },
  modalCancelButton: {
    backgroundColor: Neutral[100],
  },
  modalCancelButtonText: {
    color: Neutral[600],
    ...Typography.body,
    fontWeight: '600',
  },
  modalSaveButton: {
    backgroundColor: theme.primary,
  },
  modalSaveButtonText: {
    color: '#FFF',
    ...Typography.body,
    fontWeight: '700',
  },
  contactList: {
    maxHeight: 200,
    backgroundColor: Neutral[50],
    borderRadius: Radius.md,
    marginBottom: Spacing.sm,
  },
  contactItem: {
    padding: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Neutral[100],
  },
  contactItemSelected: {
    backgroundColor: theme.primary + '18',
  },
  contactItemText: {
    ...Typography.body,
    color: Neutral[700],
  },
  phoneContactList: {
    flex: 1,
    marginVertical: Spacing.sm,
  },
  phonePickerContent: {maxHeight: undefined, padding: Spacing.base},
  phonePickerHeader: {flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.base, gap: 12},
  phoneSearch: {flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, backgroundColor: Neutral[50], borderRadius: Radius.md, borderWidth: 1, borderColor: Neutral[200]},
  phoneSearchInput: {flex: 1, paddingVertical: 12, color: Neutral[800], ...Typography.body},
  phoneResultCount: {...Typography.bodySm, color: Neutral[500]},
  phoneCountRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.sm},
  phoneContactAvatar: {width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center'},
  phoneContactItem: {
    height: 80,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Neutral[50],
    borderRadius: Radius.md,
    marginBottom: 6,
  },
  phoneContactName: {
    ...Typography.titleSm,
    color: Neutral[800],
    marginBottom: 4,
  },
  phoneContactPhone: {
    ...Typography.bodyMd,
    color: Neutral[500],
  },
  groupPickerList: {
    maxHeight: 300,
  },
  groupPickerOption: {
    padding: Spacing.base,
    borderRadius: Radius.md,
    backgroundColor: Neutral[50],
    marginBottom: Spacing.sm,
  },
  groupPickerOptionSelected: {
    backgroundColor: theme.primary,
  },
  groupPickerOptionText: {
    ...Typography.body,
    color: Neutral[700],
  },
  groupPickerOptionTextSelected: {
    color: '#FFF',
    fontWeight: '700',
  },
  relationTypeSelector: {
    backgroundColor: Neutral[0],
    padding: Spacing.base,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Neutral[200],
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.base,
  },
  relationTypeSelectorText: {
    ...Typography.body,
    color: Neutral[700],
    flex: 1,
  },
  relationTypeSelectorIcon: {
    fontSize: 12,
    color: Neutral[500],
  },
  relationTypeOption: {
    padding: Spacing.base,
    borderRadius: Radius.md,
    backgroundColor: Neutral[50],
    marginBottom: Spacing.sm,
  },
  relationTypeOptionSelected: {
    backgroundColor: theme.primary,
  },
  relationTypeOptionText: {
    ...Typography.body,
    color: Neutral[700],
  },
  relationTypeOptionTextSelected: {
    color: '#FFF',
    fontWeight: '700',
  },
  genderRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  genderBtn: {
    flex: 1,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Neutral[300],
    alignItems: 'center',
    backgroundColor: Neutral[50],
  },
  genderBtnActive: {
    backgroundColor: theme.primary,
    borderColor: theme.primary,
  },
  genderBtnText: {
    ...Typography.body,
    color: Neutral[600],
    fontWeight: '600',
  },
  genderBtnTextActive: {
    color: '#FFF',
  },
  giftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    backgroundColor: Neutral[50],
    borderRadius: Radius.sm,
    marginBottom: 4,
  },
  giftText: {
    ...Typography.body,
    color: Neutral[700],
    flex: 1,
    marginRight: 8,
  },
  giftInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  giftAddBtn: {
    backgroundColor: theme.primary,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default AddContactScreen;
