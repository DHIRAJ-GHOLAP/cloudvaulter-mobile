import React, { useState, useCallback, useMemo } from 'react';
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../../context/ThemeContext';
import { filesApi } from '../../lib/api';
import { Colors } from '../../constants/colors';
import { formatBytes } from '../../lib/utils';
import { RootStackParamList } from '../../../App';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

type FilterType = 'all' | 'photo' | 'video';

const GRID_GAP = 4;
const GRID_PADDING = 16;
const NUM_COLUMNS = 3;
const SCREEN_WIDTH = Dimensions.get('window').width;
const TILE_SIZE = Math.floor((SCREEN_WIDTH - GRID_PADDING * 2 - GRID_GAP * (NUM_COLUMNS - 1)) / NUM_COLUMNS);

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
  const { colors, isDark } = useTheme();
  const navigation = useNavigation<NavProp>();

  const [media, setMedia] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [filter, setFilter] = useState<FilterType>('all');
  const [search, setSearch] = useState('');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const fetchMedia = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const data = await filesApi.getMedia(200);
      setMedia(Array.isArray(data) ? data : []);
    } catch (error) {
      console.warn('Error fetching gallery media:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchMedia(media.length > 0);
    }, [fetchMedia, media.length])
  );

  const handleRefresh = () => {
    setRefreshing(true);
    fetchMedia(true);
  };

  const filteredMedia = useMemo(() => {
    const q = search.trim().toLowerCase();
    return media.filter((item) => {
      const video = isVideoItem(item);
      if (filter === 'photo' && video) return false;
      if (filter === 'video' && !video) return false;
      if (!q) return true;
      const name = (item?.name || item?.key || '').toLowerCase();
      const tags = Array.isArray(item?.ai_tags) ? item.ai_tags.join(' ').toLowerCase() : '';
      return name.includes(q) || tags.includes(q);
    });
  }, [media, filter, search]);

  const counts = useMemo(() => {
    let photos = 0;
    let videos = 0;
    for (const item of media) {
      if (isVideoItem(item)) videos++;
      else photos++;
    }
    return { all: media.length, photo: photos, video: videos };
  }, [media]);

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
          await filesApi.upload(asset.uri, filename, mimeType);
          uploadedCount++;
        } catch (err: any) {
          lastError = err?.response?.data?.detail || err?.message || 'Upload failed';
        }
      }

      await fetchMedia(true);
      if (uploadedCount === result.assets.length) {
        Alert.alert('Uploaded', `${uploadedCount} ${uploadedCount === 1 ? 'item' : 'items'} added to CloudGallery.`);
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

    Alert.alert(
      'Delete Media',
      `Permanently remove ${count} selected ${count === 1 ? 'item' : 'items'}?`,
      [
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
      ]
    );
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
            backgroundColor: colors.card,
            borderColor: isSelected ? Colors.primary : colors.border,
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
          <View style={[styles.placeholderTile, { backgroundColor: colors.surfaceVariant }]}>
            <Ionicons
              name={video ? 'videocam-outline' : 'image-outline'}
              size={24}
              color={colors.mutedForeground}
            />
            <Text style={[styles.extText, { color: colors.mutedForeground }]}>
              {getFileExtension(item)}
            </Text>
          </View>
        )}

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
                backgroundColor: isSelected ? Colors.primary : 'rgba(17,15,13,0.55)',
                borderColor: isSelected ? Colors.primary : '#FFFFFF',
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
    { key: 'all', label: 'All', count: counts.all },
    { key: 'photo', label: 'Photos', count: counts.photo },
    { key: 'video', label: 'Videos', count: counts.video },
  ];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: colors.foreground }]}>Photos</Text>
          <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
            {media.length === 0
              ? 'Your private encrypted gallery'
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
                style={[styles.uploadButton, { backgroundColor: colors.destructive }]}
                onPress={handleBatchDelete}
              >
                <Ionicons name="trash-outline" size={16} color="#FFFFFF" />
                <Text style={styles.uploadButtonText}>({selectedIds.size})</Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity
              style={[styles.uploadButton, { backgroundColor: Colors.primary }]}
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
          )}
        </View>
      </View>

      {/* Search & Filter Row */}
      <View style={styles.controls}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Ionicons name="search-outline" size={16} color={colors.mutedForeground} />
          <TextInput
            style={[styles.searchInput, { color: colors.foreground }]}
            placeholder="Search photos, tags, or names..."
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
                    ? { backgroundColor: Colors.primary, borderColor: Colors.primary }
                    : { backgroundColor: colors.card, borderColor: colors.border },
                ]}
                onPress={() => setFilter(tab.key)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.pillText,
                    { color: active ? '#FFFFFF' : colors.foreground },
                  ]}
                >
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

      {/* Gallery Grid */}
      {loading && media.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : filteredMedia.length === 0 ? (
        <View style={styles.emptyBox}>
          <View
            style={[
              styles.emptyIconWrap,
              { backgroundColor: isDark ? 'rgba(255,107,0,0.12)' : 'rgba(255,107,0,0.08)' },
            ]}
          >
            <Ionicons name="images-outline" size={34} color={Colors.primary} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
            {search ? 'No matching media' : 'No photos or videos yet'}
          </Text>
          <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
            {search
              ? 'Try another filename or filter.'
              : 'Shape it your way — feels like yours, no burden, no stress. Tap Upload to back up memories securely.'}
          </Text>
          {!search && (
            <TouchableOpacity
              style={[styles.emptyAction, { backgroundColor: Colors.primary }]}
              onPress={handleUploadMedia}
              disabled={uploading}
            >
              <Ionicons name="cloud-upload-outline" size={16} color="#FFFFFF" />
              <Text style={styles.emptyActionText}>Add Photos</Text>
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
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={Colors.primary}
            />
          }
        />
      )}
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
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { fontSize: 12, fontWeight: '500', marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 10,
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
    borderRadius: 10,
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
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 0 },
  pillsRow: { flexDirection: 'row', gap: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 8,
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
  tile: {
    width: TILE_SIZE,
    height: TILE_SIZE,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
  placeholderTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  extText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  videoBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(17,15,13,0.75)',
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
    borderRadius: 10,
  },
  emptyActionText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
