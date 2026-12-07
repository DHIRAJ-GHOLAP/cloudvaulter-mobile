import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  TextInput,
  RefreshControl,
  Alert,
  ActivityIndicator,
  Dimensions,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-toast-message';
import { useTheme } from '../../context/ThemeContext';
import { filesApi } from '../../lib/api';
import { Colors } from '../../constants/colors';
import { formatBytes } from '../../lib/utils';
import { RootStackParamList } from '../../../App';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

type FilterType = 'all' | 'photo' | 'video' | 'albums';

const GRID_GAP = 4;
const GRID_PADDING = 16;
const NUM_COLUMNS = 3;
const SCREEN_WIDTH = Dimensions.get('window').width;
const TILE_SIZE = Math.floor((SCREEN_WIDTH - GRID_PADDING * 2 - GRID_GAP * (NUM_COLUMNS - 1)) / NUM_COLUMNS);
const NETFLIX_RED = '#E50914';

function isVideoItem(item: any): boolean {
  const ctype = (item?.content_type || '').toLowerCase();
  const name = (item?.name || item?.key || '').toLowerCase();
  return ctype.startsWith('video/') || /\.(mp4|mov|mkv|avi|webm|m4v)$/.test(name);
}

function getFileExtension(item: any): string {
  const name = (item?.name || item?.key || '').split('.').pop() || 'FILE';
  return name.slice(0, 4).toUpperCase();
}

export default function PhotosScreen() {
  const { colors } = useTheme();
  const navigation = useNavigation<NavProp>();

  const [media, setMedia] = useState<any[]>([]);
  const [albums, setAlbums] = useState<any[]>([]);
  const [albumPath, setAlbumPath] = useState<{ id?: string; name: string }[]>([{ name: 'Albums' }]);
  const [albumFiles, setAlbumFiles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [filter, setFilter] = useState<FilterType>('all');
  const [search, setSearch] = useState('');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [newAlbumModal, setNewAlbumModal] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const requestedThumbsRef = useRef<Set<string>>(new Set());

  const currentAlbumId = albumPath[albumPath.length - 1]?.id;

  const fetchMedia = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [mediaData, folderData] = await Promise.allSettled([
        filesApi.getMedia(200),
        filesApi.list(filter === 'albums' ? currentAlbumId : undefined),
      ]);

      if (mediaData.status === 'fulfilled' && Array.isArray(mediaData.value)) {
        setMedia(mediaData.value);

        // Request server thumbnail backfill once per missing item
        const missing = mediaData.value.filter(
          (m) => !m.thumbnail_url && !requestedThumbsRef.current.has(m.id || m.key)
        );
        if (missing.length > 0) {
          missing.slice(0, 10).forEach((m) => requestedThumbsRef.current.add(m.id || m.key));
          Promise.allSettled(
            missing.slice(0, 10).map((m) => filesApi.requestThumbnail(m.id))
          ).catch(() => {});
        }
      }

      if (folderData.status === 'fulfilled' && folderData.value) {
        setAlbums(folderData.value.folders || []);
        setAlbumFiles(
          (folderData.value.files || []).filter(
            (f: any) =>
              (f.content_type || '').startsWith('image/') ||
              (f.content_type || '').startsWith('video/') ||
              /\.(jpg|jpeg|png|webp|gif|mp4|mov|webm)$/i.test(f.name || f.filename || '')
          )
        );
      }
    } catch (error) {
      console.warn('Error fetching gallery media:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter, currentAlbumId]);

  useFocusEffect(
    useCallback(() => {
      fetchMedia(media.length > 0);
    }, [fetchMedia, media.length])
  );

  const handleRefresh = () => {
    setRefreshing(true);
    fetchMedia(true);
  };

  const activeMediaSource = filter === 'albums' ? albumFiles : media;

  const filteredMedia = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeMediaSource.filter((item) => {
      const video = isVideoItem(item);
      if (filter === 'photo' && video) return false;
      if (filter === 'video' && !video) return false;
      if (!q) return true;
      const name = (item?.name || item?.filename || item?.key || '').toLowerCase();
      const tags = Array.isArray(item?.ai_tags) ? item.ai_tags.join(' ').toLowerCase() : '';
      return name.includes(q) || tags.includes(q);
    });
  }, [activeMediaSource, filter, search]);

  const counts = useMemo(() => {
    let photos = 0;
    let videos = 0;
    for (const item of media) {
      if (isVideoItem(item)) videos++;
      else photos++;
    }
    return { all: media.length, photo: photos, video: videos, albums: albums.length };
  }, [media, albums.length]);

  const featuredItem = useMemo(
    () => media.find((m) => !!m.thumbnail_url) || media[0] || null,
    [media]
  );

  const handleUploadMedia = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission needed', 'Allow photo library access to upload photos and videos.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        quality: 0.92,
      });

      if (result.canceled || !result.assets?.length) return;

      setUploading(true);
      let uploadedCount = 0;
      let lastError = '';

      for (const asset of result.assets) {
        try {
          const filename = asset.fileName || `media_${Date.now()}.${asset.type === 'video' ? 'mp4' : 'jpg'}`;
          const mimeType = asset.mimeType || (asset.type === 'video' ? 'video/mp4' : 'image/jpeg');
          await filesApi.upload(
            asset.uri,
            filename,
            mimeType,
            filter === 'albums' ? currentAlbumId : undefined
          );
          uploadedCount++;
        } catch (err: any) {
          lastError = err?.response?.data?.detail || err?.message || 'Upload failed';
        }
      }

      await fetchMedia(true);
      if (uploadedCount === result.assets.length) {
        Toast.show({
          type: 'success',
          text1: 'Uploaded',
          text2: `${uploadedCount} ${uploadedCount === 1 ? 'item' : 'items'} added to Gallery`,
        });
      } else if (uploadedCount > 0) {
        Alert.alert('Partial Upload', `${uploadedCount} of ${result.assets.length} uploaded. ${lastError}`);
      } else {
        Alert.alert('Upload Failed', lastError || 'Please verify your wallet balance and connection.');
      }
    } catch (error: any) {
      Alert.alert('Upload Error', error?.message || 'Could not pick media files.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateAlbum = async () => {
    if (!newAlbumName.trim()) return;
    try {
      await filesApi.createFolder(newAlbumName.trim(), currentAlbumId);
      setNewAlbumName('');
      setNewAlbumModal(false);
      await fetchMedia(true);
      Toast.show({ type: 'success', text1: 'Album Created' });
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not create album.');
    }
  };

  const handleShareAlbum = async (album: any) => {
    try {
      const nextShared = !album.is_shared;
      const res = await filesApi.toggleFolderSharing(album.id || album._id, nextShared);
      await fetchMedia(true);
      if (nextShared && res?.share_token) {
        const shareUrl = `https://gallery.cloudvaulter.space/album/${res.share_token}`;
        await Clipboard.setStringAsync(shareUrl);
        Toast.show({ type: 'success', text1: 'Album Link Copied', text2: shareUrl });
      } else {
        Toast.show({ type: 'info', text1: 'Album Sharing Stopped' });
      }
    } catch (err: any) {
      Alert.alert('Share Failed', err?.message || 'Could not update album sharing.');
    }
  };

  const handleDeleteAlbum = (album: any) => {
    Alert.alert('Delete Album', `Delete "${album.name}" and its contents?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await filesApi.deleteFolder(album.id || album._id);
          await fetchMedia(true);
        },
      },
    ]);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      if (next.size === 0) setSelectionMode(false);
      return next;
    });
  };

  const exitSelection = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  };

  const handleBatchDelete = () => {
    const count = selectedIds.size;
    if (count === 0) return;

    Alert.alert('Delete Media', `Permanently remove ${count} selected ${count === 1 ? 'item' : 'items'}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const ids = Array.from(selectedIds);
          await Promise.allSettled(ids.map((id) => filesApi.delete(id)));
          exitSelection();
          fetchMedia(true);
        },
      },
    ]);
  };

  const renderTile = ({ item }: { item: any }) => {
    const id = item.id || item.key;
    const video = isVideoItem(item);
    const isSelected = selectedIds.has(id);

    return (
      <TouchableOpacity
        style={[
          styles.tile,
          {
            backgroundColor: '#181818',
            borderColor: isSelected ? NETFLIX_RED : colors.border,
            borderWidth: isSelected ? 2 : 1,
          },
        ]}
        activeOpacity={0.82}
        onPress={() => {
          if (selectionMode) {
            toggleSelect(id);
          } else {
            navigation.navigate('FilePreview', { file: item });
          }
        }}
        onLongPress={() => {
          if (!selectionMode) setSelectionMode(true);
          toggleSelect(id);
        }}
      >
        {item.thumbnail_url ? (
          <Image source={{ uri: item.thumbnail_url }} style={styles.tileImage} resizeMode="cover" />
        ) : (
          <View style={styles.posterFallback}>
            <Ionicons name={video ? 'play-circle' : 'image'} size={24} color={NETFLIX_RED} />
            <Text style={styles.posterExt}>{getFileExtension(item)}</Text>
            <Text style={styles.posterName} numberOfLines={1}>
              {item.name || item.filename || 'Media'}
            </Text>
          </View>
        )}

        <View style={styles.netflixRibbon}>
          <Text style={styles.netflixRibbonText}>C</Text>
        </View>

        {video && (
          <View style={styles.videoBadge}>
            <Ionicons name="play" size={10} color="#FFFFFF" />
          </View>
        )}

        {selectionMode && (
          <View
            style={[
              styles.checkCircle,
              {
                backgroundColor: isSelected ? NETFLIX_RED : 'rgba(17,15,13,0.65)',
                borderColor: isSelected ? NETFLIX_RED : '#FFFFFF',
              },
            ]}
          >
            {isSelected && <Ionicons name="checkmark" size={13} color="#FFFFFF" />}
          </View>
        )}
      </TouchableOpacity>
    );
  };

  const filterTabs: { key: FilterType; label: string; count: number }[] = [
    { key: 'all', label: 'Home', count: counts.all },
    { key: 'photo', label: 'Photos', count: counts.photo },
    { key: 'video', label: 'Videos', count: counts.video },
    { key: 'albums', label: 'Albums', count: counts.albums },
  ];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Netflix-Inspired Header */}
      <View style={styles.header}>
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[styles.brandWord, { color: NETFLIX_RED }]}>CLOUDVAULT</Text>
            <Text style={[styles.brandSub, { color: colors.foreground }]}>GALLERY</Text>
          </View>
          <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
            {media.length === 0
              ? 'Netflix-style encrypted photos & video vault'
              : `${counts.photo} photos · ${counts.video} videos · ${formatBytes(
                  media.reduce((acc, m) => acc + (Number(m.size) || 0), 0)
                )}`}
          </Text>
        </View>

        <View style={styles.headerActions}>
          {selectionMode ? (
            <>
              <TouchableOpacity
                style={[styles.iconButton, { borderColor: colors.border, backgroundColor: colors.card }]}
                onPress={exitSelection}
              >
                <Ionicons name="close" size={18} color={colors.foreground} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.uploadButton, { backgroundColor: NETFLIX_RED }]}
                onPress={handleBatchDelete}
              >
                <Ionicons name="trash-outline" size={16} color="#FFFFFF" />
                <Text style={styles.uploadButtonText}>({selectedIds.size})</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              {filter === 'albums' && (
                <TouchableOpacity
                  style={[styles.iconButton, { borderColor: colors.border, backgroundColor: colors.card }]}
                  onPress={() => setNewAlbumModal(true)}
                >
                  <Ionicons name="folder-open-outline" size={18} color={NETFLIX_RED} />
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[styles.uploadButton, { backgroundColor: NETFLIX_RED }]}
                onPress={handleUploadMedia}
                disabled={uploading}
                activeOpacity={0.85}
              >
                {uploading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="add" size={18} color="#FFFFFF" />
                    <Text style={styles.uploadButtonText}>Upload</Text>
                  </>
                )}
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>

      {/* Search & Category Pills */}
      <View style={styles.controls}>
        <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="search-outline" size={16} color={colors.mutedForeground} />
          <TextInput
            style={[styles.searchInput, { color: colors.foreground }]}
            placeholder="Search photos, videos, albums, tags..."
            placeholderTextColor={colors.mutedForeground}
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={16} color={colors.mutedForeground} />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.pillsRow}>
          {filterTabs.map((tab) => {
            const active = filter === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[
                  styles.pill,
                  active
                    ? { backgroundColor: NETFLIX_RED, borderColor: NETFLIX_RED }
                    : { backgroundColor: colors.card, borderColor: colors.border },
                ]}
                onPress={() => setFilter(tab.key)}
                activeOpacity={0.8}
              >
                <Text style={[styles.pillText, { color: active ? '#FFFFFF' : colors.foreground }]}>
                  {tab.label}
                </Text>
                <Text
                  style={[
                    styles.pillCount,
                    { color: active ? 'rgba(255,255,255,0.85)' : colors.mutedForeground },
                  ]}
                >
                  {tab.count}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Content */}
      {loading && media.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={NETFLIX_RED} />
        </View>
      ) : filter === 'albums' && albums.length === 0 && filteredMedia.length === 0 && albumPath.length === 1 ? (
        <View style={styles.emptyBox}>
          <View style={[styles.emptyIconWrap, { backgroundColor: 'rgba(229,9,20,0.12)' }]}>
            <Ionicons name="albums-outline" size={34} color={NETFLIX_RED} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No albums yet</Text>
          <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
            Create an album to organize and share media collections via gallery.cloudvaulter.space.
          </Text>
          <TouchableOpacity
            style={[styles.emptyAction, { backgroundColor: NETFLIX_RED }]}
            onPress={() => setNewAlbumModal(true)}
          >
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text style={styles.emptyActionText}>New Album</Text>
          </TouchableOpacity>
        </View>
      ) : filter !== 'albums' && filteredMedia.length === 0 ? (
        <View style={styles.emptyBox}>
          <View style={[styles.emptyIconWrap, { backgroundColor: 'rgba(229,9,20,0.12)' }]}>
            <Ionicons name="film-outline" size={34} color={NETFLIX_RED} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
            {search ? 'No matching media' : 'No photos or videos yet'}
          </Text>
          <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
            {search
              ? 'Try another filename, tag, or filter.'
              : 'Shape it your way — feels like yours, no burden, no stress. Tap Upload to add media.'}
          </Text>
          {!search && (
            <TouchableOpacity
              style={[styles.emptyAction, { backgroundColor: NETFLIX_RED }]}
              onPress={handleUploadMedia}
              disabled={uploading}
            >
              <Ionicons name="cloud-upload-outline" size={16} color="#FFFFFF" />
              <Text style={styles.emptyActionText}>Add Media</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <FlatList
          data={filteredMedia}
          keyExtractor={(item) => item.id || item.key}
          numColumns={NUM_COLUMNS}
          renderItem={renderTile}
          contentContainerStyle={styles.gridContent}
          columnWrapperStyle={styles.gridRow}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            filter === 'albums' ? (
              <View style={{ marginBottom: 12, gap: 8 }}>
                {albumPath.length > 1 && (
                  <TouchableOpacity
                    style={[styles.albumRow, { backgroundColor: colors.card, borderColor: colors.border }]}
                    onPress={() => setAlbumPath((prev) => prev.slice(0, prev.length - 1))}
                  >
                    <Ionicons name="return-up-back" size={18} color={NETFLIX_RED} />
                    <Text style={[styles.albumTitle, { color: colors.foreground, marginLeft: 10 }]}>
                      Back to {albumPath[albumPath.length - 2]?.name || 'Albums'}
                    </Text>
                  </TouchableOpacity>
                )}
                {albums
                  .filter((a) => !search || a.name.toLowerCase().includes(search.toLowerCase()))
                  .map((album) => (
                    <TouchableOpacity
                      key={album.id}
                      style={[
                        styles.albumRow,
                        { backgroundColor: colors.card, borderColor: album.is_shared ? NETFLIX_RED : colors.border },
                      ]}
                      onPress={() => setAlbumPath((prev) => [...prev, { id: album.id, name: album.name }])}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                        <View style={[styles.albumIcon, { backgroundColor: 'rgba(229,9,20,0.14)' }]}>
                          <Ionicons name="folder" size={18} color={NETFLIX_RED} />
                        </View>
                        <View style={{ marginLeft: 10, flex: 1 }}>
                          <Text style={[styles.albumTitle, { color: colors.foreground }]} numberOfLines={1}>
                            {album.name}
                          </Text>
                          <Text style={{ fontSize: 11, color: colors.mutedForeground }}>
                            {album.is_shared ? 'Shared Album' : 'Private Album'}
                          </Text>
                        </View>
                      </View>
                      <TouchableOpacity
                        onPress={() => handleShareAlbum(album)}
                        style={{ padding: 6 }}
                      >
                        <Ionicons
                          name={album.is_shared ? 'link' : 'share-social-outline'}
                          size={18}
                          color={album.is_shared ? NETFLIX_RED : colors.mutedForeground}
                        />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleDeleteAlbum(album)}
                        style={{ padding: 6 }}
                      >
                        <Ionicons name="trash-outline" size={18} color="#DC2626" />
                      </TouchableOpacity>
                    </TouchableOpacity>
                  ))}
              </View>
            ) : filter === 'all' && !search && featuredItem ? (
              <TouchableOpacity
                style={styles.heroCard}
                activeOpacity={0.9}
                onPress={() => navigation.navigate('FilePreview', { file: featuredItem })}
              >
                {featuredItem.thumbnail_url ? (
                  <Image
                    source={{ uri: featuredItem.thumbnail_url }}
                    style={styles.heroBg}
                    resizeMode="cover"
                  />
                ) : null}
                <View style={styles.heroOverlay}>
                  <View style={styles.heroTagRow}>
                    <Text style={styles.heroBadgeC}>C</Text>
                    <Text style={styles.heroTagText}>FEATURED VAULT ORIGINAL</Text>
                  </View>
                  <Text style={styles.heroTitle} numberOfLines={1}>
                    {featuredItem.name || featuredItem.filename}
                  </Text>
                  <View style={styles.heroCta}>
                    <Ionicons name="play" size={14} color="#000000" />
                    <Text style={styles.heroCtaText}>
                      {isVideoItem(featuredItem) ? 'Play Video' : 'View Original'}
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            ) : null
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={NETFLIX_RED}
            />
          }
        />
      )}

      {/* New Album Modal */}
      <Modal visible={newAlbumModal} transparent animationType="fade" onRequestClose={() => setNewAlbumModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Create New Album</Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]}
              placeholder="Album title..."
              placeholderTextColor={colors.mutedForeground}
              value={newAlbumName}
              onChangeText={setNewAlbumName}
              autoFocus
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalBtn, { borderColor: colors.border, borderWidth: 1 }]}
                onPress={() => setNewAlbumModal(false)}
              >
                <Text style={{ color: colors.foreground, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: NETFLIX_RED }]}
                onPress={handleCreateAlbum}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Create</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: GRID_PADDING,
    paddingTop: 12,
    paddingBottom: 10,
  },
  brandWord: { fontSize: 18, fontWeight: '900', letterSpacing: -0.5 },
  brandSub: { fontSize: 11, fontWeight: '700', letterSpacing: 1.5 },
  subtitle: { fontSize: 12, fontWeight: '500', marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  uploadButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  controls: {
    paddingHorizontal: GRID_PADDING,
    paddingBottom: 10,
    gap: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 0 },
  pillsRow: { flexDirection: 'row', gap: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    height: 32,
    borderRadius: 6,
    borderWidth: 1,
  },
  pillText: { fontSize: 12, fontWeight: '700' },
  pillCount: { fontSize: 11, fontWeight: '600' },
  gridContent: {
    paddingHorizontal: GRID_PADDING,
    paddingBottom: 24,
  },
  gridRow: {
    gap: GRID_GAP,
    marginBottom: GRID_GAP,
  },
  heroCard: {
    height: 170,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#141414',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#2B2B2B',
  },
  heroBg: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    opacity: 0.72,
  },
  heroOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 14,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  heroTagRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  heroBadgeC: {
    backgroundColor: NETFLIX_RED,
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 2,
  },
  heroTagText: { color: '#E5E5E5', fontSize: 10, fontWeight: '700', letterSpacing: 1.4 },
  heroTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', marginBottom: 8 },
  heroCta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
  },
  heroCtaText: { color: '#000000', fontSize: 12, fontWeight: '800' },
  tile: {
    width: TILE_SIZE,
    height: TILE_SIZE,
    borderRadius: 6,
    overflow: 'hidden',
    position: 'relative',
  },
  tileImage: { width: '100%', height: '100%' },
  posterFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
    gap: 3,
    backgroundColor: '#1B1B1B',
  },
  posterExt: { color: '#B3B3B3', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  posterName: { color: '#F5F5F5', fontSize: 10, fontWeight: '600', textAlign: 'center' },
  netflixRibbon: {
    position: 'absolute',
    top: 5,
    left: 5,
    backgroundColor: NETFLIX_RED,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 2,
  },
  netflixRibbonText: { color: '#FFFFFF', fontSize: 8, fontWeight: '900' },
  videoBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(17,15,13,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircle: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  albumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  albumIcon: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  albumTitle: { fontSize: 14, fontWeight: '700' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
  },
  emptyIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', marginBottom: 6, letterSpacing: -0.3 },
  emptySubtitle: { fontSize: 13, textAlign: 'center', lineHeight: 19, marginBottom: 18 },
  emptyAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    height: 40,
    borderRadius: 8,
  },
  emptyActionText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 24 },
  modalCard: { borderRadius: 12, borderWidth: 1, padding: 20 },
  modalTitle: { fontSize: 17, fontWeight: '700', marginBottom: 12 },
  modalInput: { height: 44, borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, fontSize: 14, marginBottom: 16 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  modalBtn: { paddingHorizontal: 16, height: 38, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
});
