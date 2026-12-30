import React, { useState, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  Alert,
  TouchableOpacity,
  Image,
  StatusBar,
  TextInput,
  ActivityIndicator,
  ScrollView,
  Platform,
} from 'react-native';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import Modal from '../components/AppModal';
import ModalCloseButton from '../components/ModalCloseButton';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../context/ThemeContext';
import { Neutral, Spacing, Radius, Shadow } from '../theme/designSystem';
import MessageService, { Conversation } from '../services/MessageService';
import StorageService from '../services/StorageService';
import FriendRequestService from '../services/FriendRequestService';
import OnlineStatusService from '../services/OnlineStatusService';
import GroupChatService from '../services/GroupChatService';
import CacheService from '../services/CacheService';
import OnlineIndicator from '../components/OnlineIndicator';
import MessagesLoading from '../components/MessagesLoading';
import { Contact, GroupChat, GroupMember } from '../types';

type NavigationProp = NativeStackNavigationProp<any>;

// Unified list item
type UnifiedItem =
  | { kind: 'dm'; conv: Conversation; lastTime: string }
  | { kind: 'group'; group: GroupChat; lastTime: string };

const ConversationsScreen: React.FC = () => {
  const { theme } = useTheme();
  const navigation = useNavigation<NavigationProp>();
  const insets = useSafeAreaInsets();
  const S = styles(theme, insets.top);

  const [unified, setUnified] = useState<UnifiedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [totalUnread, setTotalUnread] = useState(0);
  const [onlineStatuses, setOnlineStatuses] = useState<Record<string, boolean>>({});

  // New conversation modal
  const [modalVisible, setModalVisible] = useState(false);
  const [goodFriendsContacts, setGoodFriendsContacts] = useState<Contact[]>([]);
  const [localContacts, setLocalContacts] = useState<Contact[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [groupStep, setGroupStep] = useState<'select' | 'name'>('select');
  const [groupName, setGroupName] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);

  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const loadInProgressRef = useRef(false);

  // Pré-peupler depuis le cache AsyncStorage sans spinner
  const loadFromCache = useCallback(async () => {
    try {
      const cached = await CacheService.getCachedConversationList();
      if (cached) {
        const {conversations: convs, groups, contacts} = cached;
        setLocalContacts(contacts);
        const merged = buildUnified(convs, groups);
        setUnified(merged);
        setLoadError(false);
        setTotalUnread(convs.reduce((s, c) => s + c.unreadCount, 0));
        setLoading(false);
      }
    } catch (error) {
      console.error('[ConversationsScreen] Cache indisponible:', error);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      // 1. Afficher le cache immédiatement
      let active = true;
      loadFromCache().then(() => {
        if (active) loadAll(true, true);
      });

      pollingRef.current = setInterval(async () => {
        loadAll(true);
        try {
          await MessageService.checkNewMessages();
          await FriendRequestService.checkNewFriendRequests();
        } catch {}
      }, 5000);

      return () => {
        active = false;
        if (pollingRef.current) clearInterval(pollingRef.current);
      };
    }, [])
  );

  const buildUnified = (convs: Conversation[], groups: GroupChat[]) => {
    const items: UnifiedItem[] = [
      ...convs.map(c => ({
        kind: 'dm' as const,
        conv: c,
        lastTime: c.lastMessageTime || '1970-01-01',
      })),
      ...groups.map(g => ({
        kind: 'group' as const,
        group: g,
        lastTime: g.updatedAt || '1970-01-01',
      })),
    ];
    items.sort((a, b) => new Date(b.lastTime).getTime() - new Date(a.lastTime).getTime());
    return items;
  };

  const loadAll = async (silent = false, showSync = false) => {
    if (loadInProgressRef.current) return;
    loadInProgressRef.current = true;
    if (showSync) setSyncing(true);
    try {
      const [convs, groups, contacts] = await Promise.all([
        MessageService.getConversations(true),
        GroupChatService.getAll(),
        StorageService.getContacts(),
      ]);
      groups.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

      setLocalContacts(contacts);

      const merged = buildUnified(convs, groups);
      setUnified(merged);
      CacheService.cacheConversationList({conversations: convs, groups, contacts}).catch(error =>
        console.error('[ConversationsScreen] Sauvegarde du cache impossible:', error),
      );

      const ids = convs.map(c => c.otherUserId);
      if (ids.length > 0) {
        OnlineStatusService.getStatuses(ids).then(setOnlineStatuses);
      }

      const unread = convs.reduce((sum, c) => sum + c.unreadCount, 0);
      setTotalUnread(unread);
      setLoadError(false);
      // Le serveur a répondu : "Aucune conversation" devient une information fiable
      setLoading(false);
    } catch (error) {
      console.error('[ConversationsScreen] Chargement impossible:', error);
      setLoadError(true);
      if (!silent) Alert.alert('Erreur', 'Impossible de charger les conversations');
    } finally {
      loadInProgressRef.current = false;
      setLoading(false);
      setRefreshing(false);
      setSyncing(false);
    }
  };

  const filterItems = (items: UnifiedItem[], query: string) => {
    if (!query.trim()) {
      return items;
    }
    const q = query.toLowerCase();
    return items.filter(item => {
      if (item.kind === 'dm') {
        const c = item.conv;
        return (
          c.otherUserFirstName?.toLowerCase().includes(q) ||
          c.otherUserLastName?.toLowerCase().includes(q) ||
          c.otherUserEmail?.toLowerCase().includes(q) ||
          c.lastMessage?.toLowerCase().includes(q)
        );
      } else {
        const g = item.group;
        return (
          g.name.toLowerCase().includes(q) ||
          g.members.some(m =>
            m.firstName.toLowerCase().includes(q) || m.lastName.toLowerCase().includes(q)
          )
        );
      }
    });
  };
  const filtered = useMemo(() => filterItems(unified, searchQuery), [unified, searchQuery]);

  const handleSearchChange = (text: string) => {
    setSearchQuery(text);
  };

  const handleRefresh = () => {
    setRefreshing(true);
    loadAll();
  };

  const openNewConversationModal = async () => {
    setSelectedIds([]);
    setGroupStep('select');
    setGroupName('');
    setModalVisible(true);
    setLoadingContacts(true);
    try {
      const [contacts, mutualIds] = await Promise.all([
        StorageService.getContacts(),
        FriendRequestService.getMutualFriendIds(),
      ]);
      const mutualSet = new Set(mutualIds);
      setGoodFriendsContacts(
        contacts.filter(c => !!c.goodfriendsUserId && mutualSet.has(c.goodfriendsUserId))
      );
    } catch {
      Alert.alert('Erreur', 'Impossible de charger les contacts');
    } finally {
      setLoadingContacts(false);
    }
  };

  const toggleContact = (id: string) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleConfirmSelection = () => {
    if (selectedIds.length === 0) return;
    if (selectedIds.length === 1) {
      // Individual conversation
      const contact = goodFriendsContacts.find(c => c.id === selectedIds[0])!;
      setModalVisible(false);
      navigation.navigate('Chat', {
        otherUserId: contact.goodfriendsUserId,
        otherUserFirstName: contact.firstName,
        otherUserLastName: contact.lastName,
        otherUserEmail: contact.email,
      });
    } else {
      // Group: go to group name step
      setGroupStep('name');
    }
  };

  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      Alert.alert('Erreur', 'Veuillez entrer un nom pour le groupe');
      return;
    }
    setCreatingGroup(true);
    try {
      const members: GroupMember[] = selectedIds.map(cid => {
        const c = goodFriendsContacts.find(x => x.id === cid)!;
        return {
          userId: c.goodfriendsUserId ?? '',
          contactId: c.id,
          firstName: c.firstName,
          lastName: c.lastName,
          photo: c.photo,
        };
      });
      const newGroup = await GroupChatService.create(groupName.trim(), members);
      setModalVisible(false);
      loadAll(true);
      navigation.navigate('GroupChat', { groupId: newGroup.id });
    } catch {
      Alert.alert('Erreur', 'Impossible de créer le groupe');
    } finally {
      setCreatingGroup(false);
    }
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    if (days === 0) return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    if (days === 1) return 'Hier';
    if (days < 7) return date.toLocaleDateString('fr-FR', { weekday: 'short' });
    return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
  };

  const formatName = (firstName?: string | null, lastName?: string | null, email?: string) => {
    if (firstName && lastName) return `${firstName} ${lastName}`;
    if (firstName) return firstName;
    if (lastName) return lastName;
    return email || '';
  };

  const renderItem = ({ item }: { item: UnifiedItem }) => {
    if (item.kind === 'dm') {
      const c = item.conv;
      // Fallback sur le nom enregistré dans le contact local si le profil Goodfriends est vide
      const localContact = localContacts.find(x => x.goodfriendsUserId === c.otherUserId);
      const resolvedFirstName = c.otherUserFirstName || localContact?.firstName;
      const resolvedLastName  = c.otherUserLastName  || localContact?.lastName;
      const name = formatName(resolvedFirstName, resolvedLastName, c.otherUserEmail);
      const initials = name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
      return (
        <TouchableOpacity
          style={[S.item, c.unreadCount > 0 && S.itemUnread]}
          onPress={() => navigation.navigate('Chat', {
            otherUserId: c.otherUserId,
            otherUserFirstName: resolvedFirstName,
            otherUserLastName: resolvedLastName,
            otherUserEmail: c.otherUserEmail,
          })}
          activeOpacity={0.7}>
          <View style={S.avatarCircle}>
            {localContact?.photo ? (
              <Image source={{ uri: localContact.photo }} style={S.avatarImage} />
            ) : (
              <Text style={S.avatarText}>{initials}</Text>
            )}
            <OnlineIndicator isOnline={onlineStatuses[c.otherUserId] ?? false} size={13} />
          </View>
          <View style={S.itemInfo}>
            <View style={S.itemTop}>
              <Text style={[S.itemName, c.unreadCount > 0 && S.itemNameBold]} numberOfLines={1}>{name}</Text>
              <Text style={S.timeText}>{formatTime(c.lastMessageTime)}</Text>
            </View>
            <View style={S.itemBottom}>
              <Text style={[S.lastMessage, c.unreadCount > 0 && S.lastMessageBold]} numberOfLines={1}>
                {c.lastMessage ? c.lastMessage : '📷 Photo'}
              </Text>
              {c.unreadCount > 0 && (
                <View style={S.badge}>
                  <Text style={S.badgeText}>{c.unreadCount > 99 ? '99+' : c.unreadCount}</Text>
                </View>
              )}
            </View>
          </View>
        </TouchableOpacity>
      );
    } else {
      const g = item.group;
      const { text, time } = GroupChatService.getLastMessage(g);
      const lastSender = g.messages.length > 0 ? g.messages[g.messages.length - 1].senderName : null;
      return (
        <TouchableOpacity
          style={S.item}
          onPress={() => navigation.navigate('GroupChat', { groupId: g.id })}
          activeOpacity={0.7}>
          <View style={[S.avatarCircle, { backgroundColor: theme.secondary || '#6d4c41' }]}>
            <MaterialIcons name="group" size={22} color="#FFF" />
          </View>
          <View style={S.itemInfo}>
            <View style={S.itemTop}>
              <Text style={S.itemName} numberOfLines={1}>{g.name}</Text>
              <Text style={S.timeText}>{formatTime(time)}</Text>
            </View>
            <Text style={S.lastMessage} numberOfLines={1}>
              {g.messages.length > 0
                ? `${lastSender}: ${text}`
                : `${g.members.length} membre${g.members.length > 1 ? 's' : ''}`}
            </Text>
          </View>
        </TouchableOpacity>
      );
    }
  };

  if (loading) {
    return (
      <View style={S.container}>
        <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
        <View style={S.header}>
          <Text style={S.headerTitle}>Messages</Text>
        </View>
        <MessagesLoading variant="list" style={{ flex: 1 }} />
      </View>
    );
  }

  return (
    <View style={S.container}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
      {/* Header */}
      <View style={S.header}>
        <View style={S.headerContent}>
          <Text style={S.headerTitle}>Messages</Text>
          {totalUnread > 0 && (
            <Text style={S.headerSubtitle}>{totalUnread} non lu{totalUnread > 1 ? 's' : ''}</Text>
          )}
        </View>
        <TouchableOpacity onPress={openNewConversationModal} style={S.headerBtn}>
          <MaterialIcons name="add-comment" size={24} color="#383830" />
        </TouchableOpacity>
      </View>

      {/* Search */}
      <View style={S.searchContainer}>
        <MaterialIcons name="search" size={20} color={Neutral[400]} style={{ marginRight: 8 }} />
        <TextInput
          placeholder="Rechercher..."
          placeholderTextColor={Neutral[400]}
          value={searchQuery}
          onChangeText={handleSearchChange}
          style={S.searchInput}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => handleSearchChange('')}>
            <MaterialIcons name="close" size={18} color={Neutral[400]} />
          </TouchableOpacity>
        )}
      </View>

      {/* List */}
      <View style={{flex: 1}}>
      {syncing && !refreshing && (
        <View style={S.syncBadge} pointerEvents="none">
          <ActivityIndicator size="small" color={theme.primary} />
          <Text style={S.syncText}>Actualisation…</Text>
        </View>
      )}
      <FlatList
        data={filtered}
        renderItem={renderItem}
        keyExtractor={item => item.kind === 'dm' ? `dm-${item.conv.otherUserId}` : `group-${item.group.id}`}
        contentContainerStyle={S.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
        ListEmptyComponent={
          <View style={S.emptyContainer}>
            <MaterialIcons name="chat-bubble-outline" size={48} color={Neutral[300]} />
            <Text style={S.emptyText}>{loadError ? 'Chargement impossible' : 'Aucune conversation'}</Text>
            <Text style={S.emptySubtext}>
              {loadError ? 'Vérifiez votre connexion puis réessayez.' : searchQuery ? 'Aucun résultat trouvé' : 'Commencez à discuter avec vos contacts GoodFriends'}
            </Text>
            {loadError && <TouchableOpacity onPress={handleRefresh}><Text style={{color: theme.primary}}>Réessayer</Text></TouchableOpacity>}
          </View>
        }
      />
      </View>

      {/* New conversation modal */}
      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={() => setModalVisible(false)}>
        <View style={S.modalOverlay}>
          <View style={S.modalContainer}>
            {/* Modal header */}
            <View style={S.modalHeader}>
              {groupStep === 'name' ? (
                <TouchableOpacity onPress={() => setGroupStep('select')} style={S.modalBackBtn}>
                  <MaterialIcons name="arrow-back" size={22} color={theme.primary} />
                </TouchableOpacity>
              ) : (
                <View style={{ width: 40 }} />
              )}
              <Text style={S.modalTitle}>
                {groupStep === 'name' ? 'Nom du groupe' : 'Nouvelle conversation'}
              </Text>
              <ModalCloseButton accessibilityLabel="Fermer" onPress={() => setModalVisible(false)} />
            </View>

            {groupStep === 'select' ? (
              <>
                {/* Selection hint */}
                <Text style={S.selectionHint}>
                  {selectedIds.length === 0
                    ? 'Sélectionnez un ou plusieurs contacts'
                    : selectedIds.length === 1
                      ? '1 sélectionné — conversation individuelle'
                      : `${selectedIds.length} sélectionnés — groupe`}
                </Text>

                {/* Contact list */}
                {loadingContacts ? (
                  <ActivityIndicator style={{ marginTop: 40 }} color={theme.primary} />
                ) : (
                  <ScrollView style={S.contactsList} keyboardShouldPersistTaps="handled">
                    {goodFriendsContacts.length === 0 ? (
                      <Text style={S.noContactsText}>Aucun contact GoodFriends trouvé</Text>
                    ) : (
                      goodFriendsContacts.map(contact => {
                        const selected = selectedIds.includes(contact.id);
                        const name = formatName(contact.firstName, contact.lastName, contact.email);
                        const initials = name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
                        return (
                          <TouchableOpacity
                            key={contact.id}
                            style={[S.contactItem, selected && S.contactItemSelected]}
                            onPress={() => toggleContact(contact.id)}
                            activeOpacity={0.7}>
                            <View style={[S.contactAvatar, selected && { backgroundColor: theme.primary }]}>
                              {selected
                                ? <MaterialIcons name="check" size={18} color="#FFF" />
                                : <Text style={S.contactAvatarText}>{initials}</Text>}
                            </View>
                            <Text style={S.contactName}>{name}</Text>
                          </TouchableOpacity>
                        );
                      })
                    )}
                  </ScrollView>
                )}

                {/* Confirm button */}
                <TouchableOpacity
                  style={[S.confirmBtn, selectedIds.length === 0 && S.confirmBtnDisabled]}
                  onPress={handleConfirmSelection}
                  disabled={selectedIds.length === 0}
                  activeOpacity={0.8}>
                  <Text style={S.confirmBtnText}>
                    {selectedIds.length <= 1 ? 'Ouvrir la conversation' : 'Créer un groupe'}
                  </Text>
                  <MaterialIcons name="arrow-forward" size={20} color="#FFF" />
                </TouchableOpacity>
              </>
            ) : (
              /* Group name step */
              <View style={S.groupNameStep}>
                <Text style={S.groupNameLabel}>Nom du groupe</Text>
                <TextInput
                  style={S.groupNameInput}
                  placeholder="Ex: Les copains de bureau"
                  placeholderTextColor={Neutral[400]}
                  value={groupName}
                  onChangeText={setGroupName}
                  autoFocus
                  maxLength={60}
                />
                <Text style={S.groupMembersHint}>
                  {selectedIds.length} participant{selectedIds.length > 1 ? 's' : ''}
                </Text>
                <TouchableOpacity
                  style={[S.confirmBtn, (!groupName.trim() || creatingGroup) && S.confirmBtnDisabled]}
                  onPress={handleCreateGroup}
                  disabled={!groupName.trim() || creatingGroup}
                  activeOpacity={0.8}>
                  {creatingGroup
                    ? <ActivityIndicator color="#FFF" size="small" />
                    : <>
                        <Text style={S.confirmBtnText}>Créer le groupe</Text>
                        <MaterialIcons name="group-add" size={20} color="#FFF" />
                      </>}
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = (theme: any, topInset: number) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingTop: topInset + Spacing.md,
    paddingBottom: Spacing.base,
    backgroundColor: theme.background,
  },
  headerContent: { flex: 1 },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#383830',
  },
  headerSubtitle: {
    fontSize: 12,
    color: Neutral[500],
    marginTop: 2,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Neutral[0],
    borderRadius: Radius.lg,
    marginHorizontal: Spacing.base,
    marginBottom: Spacing.sm,
    paddingHorizontal: Spacing.base,
    paddingVertical: 10,
    ...Shadow.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: theme.text,
    padding: 0,
  },
  list: {
    paddingHorizontal: Spacing.base,
    paddingTop: 4,
    paddingBottom: 96,
    gap: 8,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.base,
    paddingVertical: 14,
    backgroundColor: Neutral[0],
    borderRadius: Radius.lg,
    ...Shadow.sm,
  },
  itemUnread: {
    borderLeftWidth: 3,
    borderLeftColor: theme.primary,
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  avatarText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 17,
  },
  avatarImage: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  itemInfo: { flex: 1, minWidth: 0 },
  itemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  itemName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    color: theme.text,
    marginRight: 8,
  },
  itemNameBold: { fontWeight: '700' },
  timeText: {
    fontSize: 12,
    color: Neutral[500],
  },
  itemBottom: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  lastMessage: {
    flex: 1,
    fontSize: 14,
    color: Neutral[500],
  },
  lastMessageBold: {
    color: theme.text,
    fontWeight: '600',
  },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: theme.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    marginLeft: 6,
  },
  badgeText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '700',
  },
  syncBadge: {
    position: 'absolute',
    top: Spacing.sm,
    alignSelf: 'center',
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: Radius.full,
    backgroundColor: '#ffffff',
    ...Shadow.sm,
  },
  syncText: {
    marginLeft: 8,
    fontSize: 13,
    color: Neutral[600],
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    paddingHorizontal: Spacing.xl,
  },
  emptyText: {
    fontSize: 17,
    fontWeight: '600',
    color: theme.text,
    marginTop: Spacing.md,
    marginBottom: Spacing.sm,
  },
  emptySubtext: {
    fontSize: 14,
    color: Neutral[500],
    textAlign: 'center',
  },
  // Modal
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: theme.background || '#fff',
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    maxHeight: '85%',
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Neutral[200],
  },
  modalBackBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.text,
  },
  selectionHint: {
    fontSize: 14,
    color: Neutral[500],
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  contactsList: {
    maxHeight: 380,
    paddingHorizontal: Spacing.sm,
  },
  noContactsText: {
    textAlign: 'center',
    color: Neutral[400],
    paddingVertical: 32,
    fontSize: 14,
  },
  contactItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    borderRadius: Radius.md,
    marginVertical: 1,
  },
  contactItemSelected: {
    backgroundColor: theme.primary + '18',
  },
  contactAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Neutral[200],
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  contactAvatarText: {
    fontWeight: '700',
    color: Neutral[600],
    fontSize: 15,
  },
  contactName: {
    fontSize: 15,
    color: theme.text,
    flex: 1,
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.primary,
    borderRadius: Radius.md,
    marginHorizontal: Spacing.base,
    marginTop: Spacing.base,
    paddingVertical: 14,
  },
  confirmBtnDisabled: {
    backgroundColor: Neutral[300],
  },
  confirmBtnText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 15,
  },
  groupNameStep: {
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.base,
  },
  groupNameLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: Neutral[600],
    marginBottom: Spacing.sm,
  },
  groupNameInput: {
    borderWidth: 1.5,
    borderColor: Neutral[300],
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
    fontSize: 15,
    color: theme.text,
    marginBottom: Spacing.md,
  },
  groupMembersHint: {
    fontSize: 14,
    color: Neutral[500],
    marginBottom: Spacing.base,
  },
});

export default ConversationsScreen;
