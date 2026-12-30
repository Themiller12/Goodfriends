import React, {useEffect, useMemo, useState} from 'react';
import {View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, Alert, Linking, Platform} from 'react-native';
import {ActivityIndicator, Button, Chip} from 'react-native-paper';
import {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {useNavigation, useRoute, RouteProp} from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import ScreenHeader from '../components/ScreenHeader';
import AuthImage from '../components/AuthImage';
import Modal from '../components/AppModal';
import ModalCloseButton from '../components/ModalCloseButton';
import ZoomableView from '../components/ZoomableView';
import {useTheme} from '../context/ThemeContext';
import {Neutral, Radius, Semantic, Shadow, Spacing} from '../theme/designSystem';
import MessageService, {Message} from '../services/MessageService';
import GroupChatService from '../services/GroupChatService';
import AuthService from '../services/AuthService';
import StorageService from '../services/StorageService';
import FriendRequestService from '../services/FriendRequestService';
import NotificationService from '../services/NotificationService';
import ConversationSettingsService, {ConversationTarget, MuteDuration, isMutedUntil} from '../services/ConversationSettingsService';
import MessageActionsService, {MessageContent, messageContent} from '../services/MessageActionsService';
import QuickReactionService from '../services/QuickReactionService';
import MessageFocusService from '../services/MessageFocusService';
import {DEFAULT_QUICK_REACTION, QUICK_REACTION_CHOICES} from '../utils/reactions';
import {DM_MESSAGES_PAGE_SIZE, GROUP_MESSAGES_PAGE_SIZE} from '../utils/messagePaging';
import {Contact, GroupChat, GroupMember} from '../types';

export type ConversationOptionsParams = ConversationTarget & {title: string};
type OptionsRoutes = {ConversationOptions: ConversationOptionsParams};
const MEDIA_PREVIEW_LIMIT = 9;
const MUTES: {label: string; value: MuteDuration}[] = [
  {label: '1 h', value: '1h'}, {label: '6 h', value: '6h'}, {label: '24 h', value: '24h'},
  {label: "Jusqu'à réactivation", value: 'forever'}, {label: 'Réactiver', value: 'off'},
];

const ConversationOptionsScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<OptionsRoutes>>();
  const route = useRoute<RouteProp<OptionsRoutes, 'ConversationOptions'>>();
  const {theme} = useTheme();
  const insets = useSafeAreaInsets();
  const {scope, targetId, title} = route.params;
  const target = useMemo(() => ({scope, targetId}), [scope, targetId]);
  const [items, setItems] = useState<MessageContent[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyError, setHistoryError] = useState(false);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'search' | 'media'>('media');
  const [showAllMedia, setShowAllMedia] = useState(false);
  const [mutedUntil, setMutedUntil] = useState(0);
  const [savingMute, setSavingMute] = useState(false);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [group, setGroup] = useState<GroupChat | null>(null);
  const [name, setName] = useState('');
  const [myId, setMyId] = useState('');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [showMembers, setShowMembers] = useState(false);
  const [savingGroup, setSavingGroup] = useState(false);
  const [photo, setPhoto] = useState<MessageContent | null>(null);
  const [now, setNow] = useState(Date.now());
  const [quickReaction, setQuickReaction] = useState(DEFAULT_QUICK_REACTION);

  const report = (error: unknown, fallback: string) => {
    console.error('[ConversationOptions]', error);
    Alert.alert('Erreur', error instanceof Error ? error.message : fallback);
  };

  const loadHistory = async (isActive: () => boolean = () => true) => {
    setLoading(true);
    setHistoryError(false);
    try {
      if (scope === 'dm') {
        const raw = await AsyncStorage.getItem(`@messages_${targetId}`);
        if (raw && isActive()) setItems((JSON.parse(raw) as Message[]).map(messageContent).reverse());
        const all: Message[] = [];
        let page = await MessageService.getConversation(targetId);
        while (isActive()) {
          all.unshift(...page);
          setItems(all.map(messageContent).reverse());
          if (page.length < DM_MESSAGES_PAGE_SIZE) break;
          const first = page[0];
          page = await MessageService.getConversation(targetId, first.createdAt, first.id);
        }
      } else {
        const result = await GroupChatService.getById(targetId);
        if (!isActive()) return;
        if (!result) throw new Error('Groupe inaccessible');
        setGroup(result);
        setName(result.name);
        if (!result.messagesLoaded) {
          setItems(result.messages.map(messageContent).reverse());
          throw new Error("L'historique complet n'a pas pu être chargé");
        }
        // getById ne renvoie que la dernière page : les précédentes sont lues une à une pour la recherche et les médias
        const all = [...result.messages];
        let page = result.messages;
        while (isActive()) {
          setItems(all.map(messageContent).reverse());
          if (page.length < GROUP_MESSAGES_PAGE_SIZE) break;
          const first = all[0];
          page = await GroupChatService.getMessagesPage(targetId, first.createdAt, first.id);
          all.unshift(...page);
        }
      }
    } catch (error) {
      if (isActive()) {
        setHistoryError(true);
        report(error, 'Historique indisponible');
      }
    } finally {
      if (isActive()) setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    setShowAllMedia(false);
    loadHistory(() => active);
    ConversationSettingsService.getCached(target).then(until => {
      if (active) setMutedUntil(until);
    }).then(() => ConversationSettingsService.load(target)).then(until => {
      if (active) setMutedUntil(until);
    }).catch(error => {if (active) report(error, 'Préférences indisponibles');})
      .finally(() => {if (active) setLoadingSettings(false);});
    AuthService.getCurrentUser().then(user => {if (active) setMyId(user?.id || '');});
    QuickReactionService.get(target).then(value => {if (active) setQuickReaction(value);});
    if (scope === 'group') {
      Promise.all([StorageService.getContacts(), FriendRequestService.getMutualFriendIds()])
        .then(([all, mutualIds]) => {
          if (active) setContacts(all.filter(c => c.goodfriendsUserId && mutualIds.includes(c.goodfriendsUserId)));
        }).catch(error => {if (active) report(error, 'Contacts indisponibles');});
    }
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => {active = false; clearInterval(timer);};
    // Les paramètres identifient une conversation immuable pendant la vie de cet écran.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const setMute = async (duration: MuteDuration) => {
    setSavingMute(true);
    try {
      setMutedUntil(await ConversationSettingsService.setMute(target, duration));
      if (duration !== 'off') {
        if (scope === 'group') NotificationService.clearGroupNotifications(targetId);
        else await NotificationService.clearMessageNotifications(targetId, [myId, targetId].sort().join('_'));
      }
    } catch (error) {report(error, 'Modification impossible');}
    finally {setSavingMute(false);}
  };

  const updateGroup = async (patch: {name?: string; members?: GroupMember[]}) => {
    setSavingGroup(true);
    try {
      await GroupChatService.update(targetId, patch);
      setGroup(previous => previous ? {...previous, ...patch} : previous);
    } catch (error) {report(error, 'Modification impossible');}
    finally {setSavingGroup(false);}
  };

  const removeMember = (member: GroupMember) => {
    if (!group) return;
    if (group.members.length <= 2) {
      Alert.alert('Membres', 'Le groupe doit garder au moins deux membres.');
      return;
    }
    Alert.alert('Retirer ce membre', `Retirer ${member.firstName} du groupe ?`, [
      {text: 'Annuler', style: 'cancel'},
      {text: 'Retirer', style: 'destructive', onPress: () =>
        updateGroup({members: group.members.filter(m => m.userId !== member.userId)})},
    ]);
  };

  const addMember = (contact: Contact) => {
    if (!group || !contact.goodfriendsUserId) return;
    updateGroup({members: [...group.members, {
      userId: contact.goodfriendsUserId, contactId: contact.id,
      firstName: contact.firstName, lastName: contact.lastName, photo: contact.photo,
    }]});
  };

  const chooseQuickReaction = async (value: string) => {
    const previous = quickReaction;
    setQuickReaction(value);
    try {
      await QuickReactionService.set(target, value);
    } catch (error) {
      setQuickReaction(previous);
      report(error, 'Modification impossible');
    }
  };

  // Retourne dans la conversation, qui affiche le message demandé
  const showInConversation = (item: MessageContent) => {
    MessageFocusService.request({scope, targetId, messageId: item.id});
    navigation.goBack();
  };

  const openMedia = async (item: MessageContent) => {
    if (item.photoUri) {setPhoto(item); return;}
    try {
      if (Platform.OS === 'ios') await MessageActionsService.share(item);
      else {
        const url = scope === 'dm' ? await MessageService.getAttachmentLink(item.id) : await GroupChatService.getAttachmentLink(item.id);
        await Linking.openURL(url);
      }
    } catch (error) {report(error, 'Média indisponible');}
  };

  const results = useMemo(() => items.filter(item => tab === 'media'
    ? !!item.photoUri || !!item.attachmentType
    : !!query.trim() && `${item.text} ${item.attachmentName || ''}`.toLocaleLowerCase('fr').includes(query.trim().toLocaleLowerCase('fr'))),
  [items, tab, query]);
  const visibleResults = tab === 'media' && !showAllMedia ? results.slice(0, MEDIA_PREVIEW_LIMIT) : results;
  const canManage = !!myId && group?.createdBy === myId;
  const muted = isMutedUntil(mutedUntil, now);
  const mediaCount = items.filter(item => item.photoUri || item.attachmentType).length;
  const actionPhoto = async (action: 'save' | 'share') => {
    if (!photo) return;
    try {
      if (action === 'share') await MessageActionsService.share(photo);
      else {
        await MessageActionsService.savePhoto(photo);
        Alert.alert('Photo enregistrée', 'La photo est disponible dans votre galerie.');
      }
    } catch (error) {report(error, 'Action impossible');}
  };

  return (
    <View style={[s.container, {backgroundColor: theme.background}]}>
      <ScreenHeader title="Options de la conversation" subtitle={group?.name || title} onBack={() => navigation.goBack()} />
      <FlatList
        key={tab}
        data={visibleResults}
        numColumns={tab === 'media' ? 3 : 1}
        keyExtractor={item => item.id}
        contentContainerStyle={{padding: 16, paddingBottom: insets.bottom + 24}}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={<>
          <View style={s.tabs}>
            {([
              {key: 'media', icon: 'photo-library', label: 'Médias', detail: `${mediaCount} partagé${mediaCount !== 1 ? 's' : ''}`},
              {key: 'search', icon: 'search', label: 'Recherche', detail: 'Dans les messages'},
            ] as const).map(option => (
              <TouchableOpacity key={option.key} accessibilityRole="tab"
                accessibilityState={{selected: tab === option.key}}
                accessibilityLabel={option.key === 'media' ? 'Médias' : 'Rechercher dans les messages'}
                style={[s.tab, tab === option.key && {backgroundColor: theme.primary + '12', borderColor: theme.primary}]}
                onPress={() => setTab(option.key)}>
                <MaterialIcons name={option.icon} size={28} color={theme.primary} />
                <Text style={s.tabLabel}>{option.label}</Text>
                <Text style={s.tabDetail}>{option.detail}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {tab === 'search' && <View style={s.search}>
            <MaterialIcons name="search" size={22} color={theme.primary} />
            <TextInput accessibilityLabel="Recherche dans la conversation" style={s.searchInput}
              placeholder="Rechercher dans la conversation" placeholderTextColor={Neutral[500]}
              value={query} onChangeText={setQuery} />
            {!!query && <TouchableOpacity accessibilityLabel="Effacer la recherche" onPress={() => setQuery('')}>
              <MaterialIcons name="close" size={20} color={Neutral[600]} />
            </TouchableOpacity>}
          </View>}
          <Text style={s.heading}>{tab === 'media' ? 'Médias partagés' : query.trim() ? `${results.length} résultat${results.length !== 1 ? 's' : ''}` : 'Retrouver un message'}</Text>
          {loading && <View style={s.member}><ActivityIndicator size="small" color={theme.primary} /><Text style={s.subtitle}>Chargement de l'historique complet…</Text></View>}
          {historyError && <Button onPress={() => loadHistory()}>Historique incomplet — Réessayer</Button>}
        </>}
        renderItem={({item}) => tab === 'media' ? (
          <TouchableOpacity accessibilityLabel={item.photoUri ? 'Ouvrir la photo' : item.attachmentName || 'Message vocal'}
            style={s.tile} onPress={() => openMedia(item)}>
            {item.photoUri ? <AuthImage uri={item.photoUri} style={s.thumbnail} resizeMode="cover" />
              : <><MaterialIcons name={item.attachmentType === 'voice' ? 'mic' : 'insert-drive-file'} size={36} color={theme.primary} />
                <Text numberOfLines={2}>{item.attachmentName || 'Message vocal'}</Text></>}
          </TouchableOpacity>
        ) : (
          <View style={s.result}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Afficher le message dans la conversation"
              activeOpacity={0.7} onPress={() => showInConversation(item)}>
              <Text style={s.subtitle}>{item.senderId === myId ? 'Vous' : scope === 'group'
                ? group?.members.find(m => m.userId === item.senderId)?.firstName || 'Membre' : title} · {new Date(item.createdAt).toLocaleString('fr-FR')}</Text>
              {!!item.text && <Text style={s.messageText}>{item.text}</Text>}
              <View style={s.resultLink}>
                <Text style={[s.resultLinkText, {color: theme.primary}]}>Afficher dans la conversation</Text>
                <MaterialIcons name="chevron-right" size={18} color={theme.primary} />
              </View>
            </TouchableOpacity>
            {(item.photoUri || item.attachmentType) && <Button onPress={() => openMedia(item)}>Voir le média</Button>}
          </View>
        )}
        ListEmptyComponent={!loading && !historyError ? <View style={s.empty}>
          <MaterialIcons name={tab === 'media' ? 'photo-library' : 'search'} size={40} color={theme.primary} />
          <Text style={s.emptyLabel}>{tab === 'media' ? 'Aucun média partagé' : query.trim() ? 'Aucun résultat' : 'Saisissez un texte pour rechercher dans tous les messages.'}</Text>
        </View> : null}
        ListFooterComponent={<View style={s.settings}>
          {tab === 'media' && results.length > MEDIA_PREVIEW_LIMIT && (
            <Button mode="outlined" icon={showAllMedia ? 'chevron-up' : 'image-multiple'} textColor={theme.primary}
              onPress={() => setShowAllMedia(previous => !previous)}>
              {showAllMedia ? 'Afficher moins' : `Tout afficher (${results.length})`}
            </Button>
          )}
          <View style={s.card}>
            <View style={s.cardHeader}>
              <View style={[s.cardIcon, {backgroundColor: theme.primary + '12'}]}>
                <MaterialIcons name="favorite-border" size={24} color={theme.primary} />
              </View>
              <View style={s.cardTitle}>
                <Text style={s.heading}>Réaction rapide</Text>
                <Text style={s.cardDescription}>Envoyée quand vous touchez deux fois un message</Text>
              </View>
            </View>
            <View style={s.emojiGrid}>{QUICK_REACTION_CHOICES.map(choice => {
              const selected = choice.value === quickReaction;
              return (
                <TouchableOpacity key={choice.value} accessibilityRole="button"
                  accessibilityLabel={`Réaction rapide ${choice.emoji}`} accessibilityState={{selected}}
                  style={[s.emojiButton, selected && {backgroundColor: theme.primary + '18', borderColor: theme.primary}]}
                  onPress={() => chooseQuickReaction(choice.value)}>
                  <Text style={s.emoji}>{choice.emoji}</Text>
                </TouchableOpacity>
              );
            })}</View>
          </View>
          <View style={s.card}>
            <View style={s.cardHeader}>
              <View style={[s.cardIcon, {backgroundColor: theme.primary + '12'}]}>
                <MaterialIcons name={muted ? 'notifications-off' : 'notifications-active'} size={24} color={theme.primary} />
              </View>
              <View style={s.cardTitle}>
                <Text style={s.heading}>Notifications</Text>
                <Text style={s.cardDescription}>{muted
                  ? mutedUntil === -1 ? "En pause jusqu'à réactivation" : `En pause jusqu'au ${new Date(mutedUntil).toLocaleString('fr-FR')}`
                  : 'Selon vos préférences générales'}</Text>
              </View>
            </View>
            <Text style={s.subtitle}>Mettre cette conversation en silencieux</Text>
            <View style={s.chips}>{MUTES.filter(option => option.value !== 'off').map(option => (
              <Chip key={option.value} selected={option.value === 'forever' && mutedUntil === -1}
                disabled={savingMute || loadingSettings} onPress={() => setMute(option.value)}>{option.label}</Chip>
            ))}</View>
            {muted && <Button mode="outlined" icon="bell-ring-outline" textColor={theme.primary}
              disabled={savingMute || loadingSettings} onPress={() => setMute('off')}>Réactiver les notifications</Button>}
            {savingMute && <ActivityIndicator size="small" color={theme.primary} />}
          </View>
          {group && <View style={s.card}>
            <View style={s.cardHeader}>
              <View style={[s.cardIcon, {backgroundColor: theme.primary + '12'}]}>
                <MaterialIcons name="group" size={24} color={theme.primary} />
              </View>
              <View style={s.cardTitle}>
                <Text style={s.heading}>Gérer le groupe</Text>
                <Text style={s.cardDescription}>{group.members.length} membres</Text>
              </View>
            </View>
            <Text style={s.subtitle}>Nom du groupe</Text>
            <TextInput accessibilityLabel="Nom du groupe" style={s.input} value={name} onChangeText={setName} maxLength={100} />
            <Button icon="pencil-outline" textColor={theme.primary}
              disabled={savingGroup || !name.trim() || name.trim() === group.name}
              onPress={() => updateGroup({name: name.trim()})}>Renommer</Button>
            <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded: showMembers}}
              style={s.membersToggle} onPress={() => setShowMembers(!showMembers)}>
              <MaterialIcons name="people-outline" size={22} color={theme.primary} />
              <Text style={s.memberName}>Membres ({group.members.length})</Text>
              <MaterialIcons name={showMembers ? 'expand-less' : 'expand-more'} size={24} color={Neutral[600]} />
            </TouchableOpacity>
            {showMembers && <>
              {group.members.map(member => (
                <View style={s.memberRow} key={member.userId}>
                  <View style={[s.memberAvatar, {backgroundColor: theme.primary + '12'}]}>
                    <Text style={{color: theme.primary}}>{member.firstName.charAt(0)}{member.lastName.charAt(0)}</Text>
                  </View>
                  <Text style={s.memberName}>{member.firstName} {member.lastName}</Text>
                  {canManage && member.userId !== group.createdBy && <Button textColor={Semantic.error} disabled={savingGroup} onPress={() => removeMember(member)}>Retirer</Button>}
                </View>
              ))}
              {canManage && <>
                <Text style={s.subtitle}>Ajouter un ami</Text>
                {contacts.filter(c => !group.members.some(m => m.userId === c.goodfriendsUserId)).map(contact => (
                  <Button icon="account-plus-outline" textColor={theme.primary} key={contact.id}
                    disabled={savingGroup} onPress={() => addMember(contact)}>{contact.firstName} {contact.lastName}</Button>
                ))}
              </>}
            </>}
            {canManage && <Button icon="delete-outline" textColor={Semantic.error} disabled={savingGroup} onPress={() => Alert.alert('Supprimer le groupe', `Supprimer "${group.name}" ?`, [
              {text: 'Annuler', style: 'cancel'},
              {text: 'Supprimer', style: 'destructive', onPress: async () => {
                try {
                  await GroupChatService.delete(targetId);
                  navigation.pop(2);
                } catch (error) {report(error, 'Suppression impossible');}
              }},
            ])}>Supprimer le groupe</Button>}
          </View>}
        </View>}
      />
      <Modal visible={!!photo} animationType="fade" backdropColor="#000" onRequestClose={() => setPhoto(null)}>
        <View style={s.lightbox}>
          {photo?.photoUri && <ZoomableView><AuthImage uri={photo.photoUri} style={s.fullPhoto} resizeMode="contain" /></ZoomableView>}
          <View style={[s.photoActions, {top: insets.top + 12}]}>
            <TouchableOpacity accessibilityLabel="Partager la photo" onPress={() => actionPhoto('share')}><MaterialIcons name="share" size={28} color="#fff" /></TouchableOpacity>
            <TouchableOpacity accessibilityLabel="Télécharger la photo" onPress={() => actionPhoto('save')}><MaterialIcons name="file-download" size={28} color="#fff" /></TouchableOpacity>
          </View>
          <ModalCloseButton style={[s.photoClose, {top: insets.top + 12}]} onPress={() => setPhoto(null)} />
        </View>
      </Modal>
    </View>
  );
};

const s = StyleSheet.create({
  container: {flex: 1},
  heading: {fontSize: 18, fontWeight: '700', color: Neutral[800], marginBottom: 8},
  subtitle: {fontSize: 13, color: Neutral[600], marginVertical: 8},
  tabs: {flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.xl},
  tab: {flex: 1, padding: Spacing.base, gap: Spacing.sm, backgroundColor: Neutral[0], borderRadius: Radius.lg, borderWidth: 1, borderColor: Neutral[200]},
  tabLabel: {fontSize: 17, fontWeight: '700', color: Neutral[800]},
  tabDetail: {fontSize: 12, color: Neutral[600]},
  search: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: Neutral[0], borderWidth: 1, borderColor: Neutral[200], borderRadius: Radius.lg, paddingHorizontal: Spacing.md, marginBottom: Spacing.base},
  searchInput: {flex: 1, paddingVertical: Spacing.md, color: Neutral[800]},
  settings: {marginTop: Spacing.xl, gap: Spacing.base},
  card: {backgroundColor: Neutral[0], borderRadius: Radius.xl, padding: Spacing.base, borderWidth: 1, borderColor: Neutral[200], ...Shadow.sm},
  cardHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.sm},
  cardIcon: {width: 44, height: 44, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center'},
  cardTitle: {flex: 1},
  cardDescription: {fontSize: 12, color: Neutral[600]},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: Spacing.base},
  emojiGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  emojiButton: {width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: Neutral[200], alignItems: 'center', justifyContent: 'center'},
  emoji: {fontSize: 24},
  resultLink: {flexDirection: 'row', alignItems: 'center', marginTop: Spacing.sm},
  resultLinkText: {fontSize: 13, fontWeight: '600'},
  input: {backgroundColor: Neutral[100], borderRadius: 12, padding: 12, color: Neutral[800]},
  member: {flexDirection: 'row', alignItems: 'center', gap: 8},
  memberRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm},
  memberAvatar: {width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center'},
  membersToggle: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.base, borderTopWidth: 1, borderTopColor: Neutral[100]},
  memberName: {flex: 1, color: Neutral[800]},
  tile: {flex: 1 / 3, aspectRatio: 1, margin: 3, backgroundColor: Neutral[100], borderRadius: Radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center'},
  thumbnail: {width: '100%', height: '100%'},
  result: {padding: Spacing.base, marginBottom: Spacing.sm, backgroundColor: Neutral[0], borderRadius: Radius.lg, borderWidth: 1, borderColor: Neutral[200]},
  empty: {alignItems: 'center', gap: Spacing.md, padding: Spacing.xl, backgroundColor: Neutral[0], borderRadius: Radius.lg},
  emptyLabel: {fontSize: 14, color: Neutral[600], textAlign: 'center'},
  messageText: {fontSize: 15, color: Neutral[800]},
  lightbox: {flex: 1},
  fullPhoto: {width: '100%', height: '100%'},
  photoActions: {position: 'absolute', left: 20, flexDirection: 'row', gap: 24, height: 40, alignItems: 'center'},
  photoClose: {position: 'absolute', right: 16},
});
export default ConversationOptionsScreen;
