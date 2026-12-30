import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Image,
  ActivityIndicator,
  Alert,
  StatusBar,
} from 'react-native';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useNavigation, useRoute} from '@react-navigation/native';
import {useTheme} from '../context/ThemeContext';
import {Neutral, Spacing, Radius, Shadow} from '../theme/designSystem';
import MessageService from '../services/MessageService';
import GroupChatService from '../services/GroupChatService';
import StorageService from '../services/StorageService';
import CacheService from '../services/CacheService';
import ShareService, {SharedContent, getFileProblem} from '../services/ShareService';
import {Contact, GroupChat} from '../types';

type Target =
  | {kind: 'dm'; id: string; firstName: string; lastName: string; email: string; photo?: string; lastTime: string}
  | {kind: 'group'; id: string; name: string; memberCount: number; lastTime: string};

const displayName = (t: Target) =>
  t.kind === 'group' ? t.name : [t.firstName, t.lastName].filter(Boolean).join(' ') || t.email;

const buildTargets = (
  conversations: {otherUserId: string; otherUserFirstName?: string | null; otherUserLastName?: string | null; otherUserEmail: string; lastMessageTime?: string | null}[],
  groups: GroupChat[],
  contacts: Contact[],
): Target[] => {
  const dms = new Map<string, Target>();
  conversations.forEach(c => {
    const local = contacts.find(x => x.goodfriendsUserId === c.otherUserId);
    dms.set(c.otherUserId, {
      kind: 'dm',
      id: c.otherUserId,
      firstName: c.otherUserFirstName || local?.firstName || '',
      lastName: c.otherUserLastName || local?.lastName || '',
      email: c.otherUserEmail,
      photo: local?.photo,
      lastTime: c.lastMessageTime || '1970-01-01',
    });
  });
  contacts.forEach(c => {
    if (c.goodfriendsUserId && !dms.has(c.goodfriendsUserId)) {
      dms.set(c.goodfriendsUserId, {
        kind: 'dm',
        id: c.goodfriendsUserId,
        firstName: c.firstName,
        lastName: c.lastName,
        email: c.email || '',
        photo: c.photo,
        lastTime: '1970-01-01',
      });
    }
  });
  const items: Target[] = [
    ...dms.values(),
    ...groups.map(g => ({
      kind: 'group' as const,
      id: g.id,
      name: g.name,
      memberCount: g.members.length,
      lastTime: g.updatedAt || '1970-01-01',
    })),
  ];
  return items.sort((a, b) => new Date(b.lastTime).getTime() - new Date(a.lastTime).getTime());
};

const describeShare = (share: SharedContent): string => {
  const parts: string[] = [];
  const images = share.files.filter(f => f.mimeType.startsWith('image/')).length;
  const others = share.files.length - images;
  if (images > 0) parts.push(`${images} photo${images > 1 ? 's' : ''}`);
  if (others > 0) parts.push(`${others} fichier${others > 1 ? 's' : ''}`);
  if (share.text) parts.push('texte');
  return parts.join(' + ');
};

const ShareTargetScreen: React.FC = () => {
  const {theme} = useTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const S = styles(theme, insets.top);
  const share = route.params?.share as SharedContent;

  const [targets, setTargets] = useState<Target[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  // Liste du cache affichée tout de suite, puis actualisée sans la masquer
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const cached = await CacheService.getCachedConversationList();
        if (active && cached) {
          setTargets(buildTargets(cached.conversations, cached.groups, cached.contacts));
          setLoading(false);
        }
      } catch {}
      setSyncing(true);
      try {
        const [conversations, groups, contacts] = await Promise.all([
          MessageService.getConversations(true),
          GroupChatService.getAll(),
          StorageService.getContacts(),
        ]);
        if (active) {
          setTargets(buildTargets(conversations, groups, contacts));
          CacheService.cacheConversationList({conversations, groups, contacts}).catch(() => undefined);
        }
      } catch {}
      if (active) {
        setLoading(false);
        setSyncing(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return targets;
    return targets.filter(t => displayName(t).toLowerCase().includes(q));
  }, [targets, query]);

  const openConversation = useCallback(
    (t: Target) => {
      const screen =
        t.kind === 'group'
          ? {name: 'GroupChat', params: {groupId: t.id}}
          : {
              name: 'Chat',
              params: {
                otherUserId: t.id,
                otherUserFirstName: t.firstName,
                otherUserLastName: t.lastName,
                otherUserEmail: t.email,
              },
            };
      navigation.reset({index: 1, routes: [{name: 'Home'}, screen]});
    },
    [navigation],
  );

  const sendTo = useCallback(
    async (t: Target) => {
      if (sendingId) return;
      setSendingId(t.id);
      try {
        await ShareService.send({scope: t.kind, id: t.id}, share);
        openConversation(t);
      } catch (e: any) {
        Alert.alert('Partage incomplet', e?.message || "Impossible d'envoyer le contenu partagé");
        setSendingId(null);
      }
    },
    [sendingId, share, openConversation],
  );

  const confirmSend = (t: Target) => {
    Alert.alert('Envoyer à ' + displayName(t) + ' ?', describeShare(share), [
      {text: 'Annuler', style: 'cancel'},
      {text: 'Envoyer', onPress: () => sendTo(t)},
    ]);
  };

  const problems = useMemo(
    () => share.files.map(getFileProblem).filter((p): p is string => !!p),
    [share],
  );

  const renderItem = ({item}: {item: Target}) => {
    const name = displayName(item);
    const initials = name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
    return (
      <TouchableOpacity style={S.item} onPress={() => confirmSend(item)} activeOpacity={0.7} disabled={!!sendingId}>
        <View style={[S.avatar, item.kind === 'group' && {backgroundColor: theme.secondary || '#6d4c41'}]}>
          {item.kind === 'group' ? (
            <MaterialIcons name="group" size={22} color="#FFF" />
          ) : item.photo ? (
            <Image source={{uri: item.photo}} style={S.avatarImage} />
          ) : (
            <Text style={S.avatarText}>{initials}</Text>
          )}
        </View>
        <View style={{flex: 1}}>
          <Text style={S.name} numberOfLines={1}>{name}</Text>
          {item.kind === 'group' && (
            <Text style={S.sub}>{item.memberCount} membre{item.memberCount > 1 ? 's' : ''}</Text>
          )}
        </View>
        {sendingId === item.id && <ActivityIndicator color={theme.primary} />}
      </TouchableOpacity>
    );
  };

  return (
    <View style={S.container}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
      <View style={S.header}>
        <TouchableOpacity onPress={() => navigation.reset({index: 0, routes: [{name: 'Home'}]})} style={S.closeBtn}>
          <MaterialIcons name="close" size={22} color="#383830" />
        </TouchableOpacity>
        <View style={{flex: 1}}>
          <Text style={S.title}>Partager avec…</Text>
          <Text style={S.sub}>{describeShare(share)}</Text>
        </View>
        {syncing && <ActivityIndicator size="small" color={theme.primary} />}
      </View>
      {problems.length > 0 && (
        <View style={S.warning}>
          {problems.map(p => (
            <Text key={p} style={S.warningText}>{p}</Text>
          ))}
        </View>
      )}
      <View style={S.search}>
        <MaterialIcons name="search" size={20} color={Neutral[400]} style={{marginRight: 8}} />
        <TextInput
          placeholder="Rechercher..."
          placeholderTextColor={Neutral[400]}
          value={query}
          onChangeText={setQuery}
          style={S.searchInput}
        />
      </View>
      {loading ? (
        <ActivityIndicator style={{marginTop: 40}} color={theme.primary} />
      ) : (
        <FlatList
          data={filtered}
          renderItem={renderItem}
          keyExtractor={item => `${item.kind}-${item.id}`}
          contentContainerStyle={S.list}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<Text style={S.empty}>Aucune conversation</Text>}
        />
      )}
    </View>
  );
};

const styles = (theme: any, topInset: number) =>
  StyleSheet.create({
    container: {flex: 1, backgroundColor: theme.background},
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: Spacing.base,
      paddingTop: topInset + Spacing.md,
      paddingBottom: Spacing.base,
    },
    closeBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: Neutral[100],
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: Spacing.md,
    },
    title: {fontSize: 20, fontWeight: '700', color: '#383830'},
    sub: {fontSize: 12, color: Neutral[500], marginTop: 2},
    warning: {
      marginHorizontal: Spacing.base,
      marginBottom: Spacing.sm,
      padding: Spacing.md,
      borderRadius: Radius.lg,
      backgroundColor: '#FFF4E5',
    },
    warningText: {fontSize: 12, color: '#8A5300'},
    search: {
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
    searchInput: {flex: 1, fontSize: 14, color: theme.text, padding: 0},
    list: {paddingHorizontal: Spacing.base, paddingBottom: 40, gap: 8},
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: Spacing.base,
      backgroundColor: Neutral[0],
      borderRadius: Radius.lg,
      ...Shadow.sm,
    },
    avatar: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: theme.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: Spacing.md,
      overflow: 'hidden',
    },
    avatarImage: {width: 44, height: 44},
    avatarText: {color: '#FFF', fontWeight: '700', fontSize: 16},
    name: {fontSize: 15, fontWeight: '500', color: theme.text},
    empty: {textAlign: 'center', color: Neutral[500], marginTop: 40},
  });

export default ShareTargetScreen;
