import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Modal,
  RefreshControl,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system';
import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-toast-message';
import { useTheme } from '../../context/ThemeContext';
import { filesApi } from '../../lib/api';
import { formatBytes, formatDate, getFileIcon, getFileColor } from '../../lib/utils';
import { Colors } from '../../constants/colors';

interface PathSegment {
  id: string | undefined;
  name: string;
}

export default function FilesScreen({ navigation, route }: any) {
  const { colors } = useTheme();

  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [path, setPath] = useState<PathSegment[]>([{ id: undefined, name: 'Home' }]);

  const [files, setFiles] = useState<any[]>([]);
  const [folders, setFolders] = useState<any[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [showActionMenu, setShowActionMenu] = useState(false);

  const currentFolderId = path[path.length - 1]?.id;

  const loadFiles = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const data = await filesApi.list(currentFolderId);
      setFiles(data.files || []);
      setFolders(data.folders || []);
    } catch (error: any) {
      console.warn('Error loading files', error);
    } finally {
      setLoading(false);
    }
  }, [currentFolderId]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  useFocusEffect(
    useCallback(() => {
      loadFiles(true);
    }, [loadFiles])
  );

  useEffect(() => {
    if (route.params?.openUpload) {
      handlePickDocument();
      navigation.setParams({ openUpload: null });
    }
  }, [route.params]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadFiles(true);
    setRefreshing(false);
  }, [loadFiles]);

  const handlePickDocument = async () => {
    setShowActionMenu(false);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        type: '*/*',
        multiple: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        for (const asset of result.assets) {
          await uploadPickedFile(asset.uri, asset.name, asset.mimeType || 'application/octet-stream');
        }
      }
    } catch (err) {
      console.warn('Document picker error', err);
    }
  };

  const handlePickImage = async () => {
    setShowActionMenu(false);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        quality: 0.95,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        for (const asset of result.assets) {
          const filename = asset.fileName || `media_${Date.now()}.${asset.type === 'video' ? 'mp4' : 'jpg'}`;
          const mimeType = asset.mimeType || (asset.type === 'video' ? 'video/mp4' : 'image/jpeg');
          await uploadPickedFile(asset.uri, filename, mimeType);
        }
      }
    } catch (err) {
      console.warn('Image picker error', err);
    }
  };

  const uploadPickedFile = async (uri: string, name: string, type: string) => {
    setUploading(true);
    setUploadProgress(0);
    try {
      await filesApi.upload(uri, name, type, currentFolderId, (prog) => {
        setUploadProgress(prog);
      });
      await loadFiles(true);
      Toast.show({
        type: 'success',
        text1: 'Upload Complete',
        text2: `${name} stored across dual clouds`,
      });
    } catch (error: any) {
      Alert.alert('Upload Failed', error?.response?.data?.detail || error?.message || 'Could not upload file.');
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    try {
      await filesApi.createFolder(newFolderName.trim(), currentFolderId);
      setNewFolderName('');
      setShowCreateFolder(false);
      await loadFiles(true);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not create folder.');
    }
  };

  const handleDeleteItem = async (id: string, isFolder: boolean) => {
    Alert.alert(
      'Delete Confirmation',
      `Are you sure you want to delete this ${isFolder ? 'folder' : 'file'}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              if (isFolder) {
                await filesApi.deleteFolder(id);
              } else {
                await filesApi.delete(id);
              }
              await loadFiles(true);
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Delete failed.');
            }
          },
        },
      ]
    );
  };

  const handleShareFile = async (file: any) => {
    try {
      const res = await filesApi.getSignedUrl(file.key || file.id || file._id, 'download');
      if (res?.url) {
        if (await Sharing.isAvailableAsync()) {
          const cacheDir = (FileSystem as any).cacheDirectory || (FileSystem as any).documentDirectory || '';
          const localPath = `${cacheDir}${file.filename || file.name || 'download'}`;
          const downloadRes = await FileSystem.downloadAsync(res.url, localPath);
          await Sharing.shareAsync(downloadRes.uri);
        } else {
          await Clipboard.setStringAsync(res.url);
          Toast.show({ type: 'success', text1: 'Signed Link Copied' });
        }
      }
    } catch (err: any) {
      Alert.alert('Share Failed', err?.response?.data?.detail || err?.message || 'Could not generate share link.');
    }
  };

  const handleArchiveFile = async (file: any) => {
    const fileId = file.id || file._id;
    try {
      await filesApi.archiveFile(fileId);
      await loadFiles(true);
      Toast.show({
        type: 'success',
        text1: 'Storage Tier Updated',
        text2: `${file.filename || file.name} moved to Archive tier`,
      });
    } catch (err: any) {
      Alert.alert('Archive Failed', err?.response?.data?.detail || err?.message || 'Could not archive file.');
    }
  };

  const navigateIntoFolder = (folder: any) => {
    setPath([...path, { id: folder.id || folder._id, name: folder.name || folder.filename }]);
  };

  const navigateToBreadcrumb = (index: number) => {
    setPath(path.slice(0, index + 1));
  };

  const handleToggleShareFolder = async (folder: any) => {
    const folderId = folder.id || folder._id;
    const nextShared = !folder.is_shared;
    try {
      const res = await filesApi.toggleFolderSharing(folderId, nextShared);
      await loadFiles(true);
      if (nextShared && res?.share_token) {
        const shareUrl = `https://app.cloudvaulter.space/share/folder/${res.share_token}`;
        await Clipboard.setStringAsync(shareUrl);
        Toast.show({
          type: 'success',
          text1: 'Folder Shared — Link Copied',
          text2: shareUrl,
        });
      } else {
        Toast.show({
          type: 'info',
          text1: 'Folder Sharing Disabled',
          text2: folder.name || 'Folder is now private',
        });
      }
    } catch (err: any) {
      Alert.alert('Share Error', err?.response?.data?.detail || err?.message || 'Could not update folder sharing.');
    }
  };

  const toggleSelectFile = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      if (next.size === 0) setSelectionMode(false);
      return next;
    });
  };

  const handleBatchDelete = () => {
    const count = selectedIds.size;
    if (count === 0) return;
    Alert.alert('Delete Selected', `Delete ${count} selected file(s)?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await Promise.allSettled(Array.from(selectedIds).map((id) => filesApi.delete(id)));
          setSelectionMode(false);
          setSelectedIds(new Set());
          await loadFiles(true);
        },
      },
    ]);
  };

  const filteredFolders = folders.filter((f) =>
    (f.name || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredFiles = files.filter((f) =>
    (f.filename || f.name || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const allItems = [
    ...filteredFolders.map((f) => ({ ...f, isFolder: true })),
    ...filteredFiles.map((f) => ({ ...f, isFolder: false })),
  ];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Search & Mode Bar */}
      <View style={styles.topBar}>
        <View style={[styles.searchWrapper, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="search-outline" size={18} color={colors.mutedForeground} style={{ marginRight: 8 }} />
          <TextInput
            style={[styles.searchInput, { color: colors.foreground }]}
            placeholder="Search files & folders..."
            placeholderTextColor={colors.mutedForeground}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color={colors.mutedForeground} />
            </TouchableOpacity>
          ) : null}
        </View>

        {selectionMode ? (
          <TouchableOpacity
            style={[styles.viewModeBtn, { backgroundColor: colors.destructive, borderColor: colors.destructive }]}
            onPress={handleBatchDelete}
          >
            <Ionicons name="trash-outline" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={[styles.viewModeBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={() => setViewMode(viewMode === 'list' ? 'grid' : 'list')}
        >
          <Ionicons
            name={viewMode === 'list' ? 'grid-outline' : 'list-outline'}
            size={20}
            color={colors.foreground}
          />
        </TouchableOpacity>
      </View>

      {/* Breadcrumbs */}
      {path.length > 1 && (
        <View style={styles.breadcrumbBar}>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={path}
            keyExtractor={(_, idx) => String(idx)}
            renderItem={({ item, index }) => {
              const isLast = index === path.length - 1;
              return (
                <View style={styles.breadcrumbItem}>
                  <TouchableOpacity onPress={() => navigateToBreadcrumb(index)}>
                    <Text
                      style={[
                        styles.breadcrumbText,
                        {
                          color: isLast ? Colors.primary : colors.mutedForeground,
                          fontWeight: isLast ? '700' : '500',
                        },
                      ]}
                    >
                      {item.name}
                    </Text>
                  </TouchableOpacity>
                  {!isLast && (
                    <Ionicons
                      name="chevron-forward"
                      size={14}
                      color={colors.mutedForeground}
                      style={{ marginHorizontal: 4 }}
                    />
                  )}
                </View>
              );
            }}
          />
        </View>
      )}

      {/* Upload Progress */}
      {uploading && (
        <View style={[styles.uploadBanner, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
            <Text style={[styles.uploadText, { color: colors.foreground }]}>Uploading file...</Text>
            <Text style={[styles.uploadPercent, { color: Colors.primary }]}>{uploadProgress}%</Text>
          </View>
          <View style={styles.progressBarTrack}>
            <View style={[styles.progressBarFill, { width: `${uploadProgress}%` }]} />
          </View>
        </View>
      )}

      {/* Files & Folders */}
      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : allItems.length === 0 ? (
        <View style={styles.centerContainer}>
          <Ionicons name="folder-open-outline" size={54} color={colors.mutedForeground} style={{ marginBottom: 12 }} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>This folder is empty</Text>
          <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
            Shape it your way — tap + below to upload files, photos, or create folders.
          </Text>
          {path.length > 1 && (
            <TouchableOpacity
              style={[styles.emptyBackBtn, { borderColor: colors.border, backgroundColor: colors.card }]}
              onPress={() => navigateToBreadcrumb(path.length - 2)}
            >
              <Ionicons name="arrow-up" size={16} color={Colors.primary} />
              <Text style={[styles.emptyBackBtnText, { color: colors.foreground }]}>
                Back to {path[path.length - 2]?.name || 'Parent'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <FlatList
          data={allItems}
          key={viewMode}
          numColumns={viewMode === 'grid' ? 2 : 1}
          keyExtractor={(item) => item.id || item._id}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            path.length > 1 ? (
              <TouchableOpacity
                style={[styles.listCard, { backgroundColor: colors.card, borderColor: colors.border, marginBottom: 10 }]}
                onPress={() => navigateToBreadcrumb(path.length - 2)}
                activeOpacity={0.7}
              >
                <View style={[styles.folderIconWrapper, { backgroundColor: colors.surfaceVariant }]}>
                  <Ionicons name="return-up-back" size={20} color={colors.foreground} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemTitle, { color: colors.foreground }]}>..</Text>
                  <Text style={[styles.itemSub, { color: colors.mutedForeground }]}>
                    Back to {path[path.length - 2]?.name || 'Home'}
                  </Text>
                </View>
              </TouchableOpacity>
            ) : null
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={Colors.primary}
              colors={[Colors.primary]}
            />
          }
          renderItem={({ item }) => {
            if (item.isFolder) {
              return (
                <TouchableOpacity
                  style={[
                    viewMode === 'grid' ? styles.gridCard : styles.listCard,
                    { backgroundColor: colors.card, borderColor: item.is_shared ? Colors.primary : colors.border },
                  ]}
                  onPress={() => navigateIntoFolder(item)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.folderIconWrapper, { backgroundColor: colors.accent }]}>
                    <Ionicons name="folder" size={24} color={colors.accentForeground} />
                  </View>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={[styles.itemTitle, { color: colors.foreground }]} numberOfLines={1}>
                      {item.name || 'Folder'}
                    </Text>
                    <Text style={[styles.itemSub, { color: colors.mutedForeground }]}>
                      {item.is_shared ? 'Shared · ' : ''}
                      {formatDate(item.created_at || item.updated_at)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleToggleShareFolder(item)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    style={{ marginRight: 12 }}
                  >
                    <Ionicons
                      name={item.is_shared ? 'link' : 'share-social-outline'}
                      size={18}
                      color={item.is_shared ? Colors.primary : colors.mutedForeground}
                    />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleDeleteItem(item.id || item._id, true)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons name="trash-outline" size={18} color="#DC2626" />
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            }

            const fileId = item.id || item._id;
            const iconName = getFileIcon(item.content_type || item.type || '');
            const iconColor = getFileColor(item.content_type || item.type || '');
            const isSelected = selectedIds.has(fileId);
            const tier = (item.storage_tier || 'HOT').toUpperCase();

            return (
              <TouchableOpacity
                style={[
                  viewMode === 'grid' ? styles.gridCard : styles.listCard,
                  {
                    backgroundColor: colors.card,
                    borderColor: isSelected ? Colors.primary : colors.border,
                    borderWidth: isSelected ? 2 : 1,
                  },
                ]}
                onPress={() => {
                  if (selectionMode) {
                    toggleSelectFile(fileId);
                  } else {
                    navigation.navigate('FilePreview', { file: item });
                  }
                }}
                onLongPress={() => {
                  if (!selectionMode) setSelectionMode(true);
                  toggleSelectFile(fileId);
                }}
                activeOpacity={0.7}
              >
                <View style={[styles.fileIconWrapper, { backgroundColor: `${iconColor}18` }]}>
                  <Ionicons name={iconName as any} size={24} color={iconColor} />
                </View>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={[styles.itemTitle, { color: colors.foreground }]} numberOfLines={1}>
                    {item.filename || item.name || 'Untitled'}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                    <View
                      style={[
                        styles.tierBadge,
                        { backgroundColor: tier === 'ARCHIVE' ? 'rgba(124,58,237,0.14)' : colors.background },
                      ]}
                    >
                      <Text
                        style={[
                          styles.tierBadgeText,
                          { color: tier === 'ARCHIVE' ? '#7C3AED' : colors.mutedForeground },
                        ]}
                      >
                        {tier}
                      </Text>
                    </View>
                    <Text style={[styles.itemSub, { color: colors.mutedForeground }]}>
                      {formatBytes(item.size || 0)}
                    </Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {tier !== 'ARCHIVE' && (
                    <TouchableOpacity
                      onPress={() => handleArchiveFile(item)}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                      <Ionicons name="archive-outline" size={18} color={colors.mutedForeground} />
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    onPress={() => handleShareFile(item)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons name="share-outline" size={18} color={colors.foreground} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleDeleteItem(fileId, false)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons name="trash-outline" size={18} color="#DC2626" />
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* Google Drive Rounded-Square FAB */}
      <TouchableOpacity
        style={[styles.fab, { backgroundColor: colors.accent, shadowColor: colors.shadow }]}
        onPress={() => setShowActionMenu(true)}
        activeOpacity={0.9}
      >
        <Ionicons name="add" size={28} color={colors.accentForeground} />
      </TouchableOpacity>

      {/* Action Menu Modal */}
      <Modal
        visible={showActionMenu}
        transparent
        animationType="fade"
        onRequestClose={() => setShowActionMenu(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowActionMenu(false)}
        >
          <View style={[styles.actionSheet, { backgroundColor: colors.card }]}>
            <Text style={[styles.actionSheetTitle, { color: colors.foreground }]}>Add to CloudVaulter</Text>

            <TouchableOpacity style={styles.actionSheetOption} onPress={handlePickDocument}>
              <View style={[styles.actionOptionIcon, { backgroundColor: 'rgba(11, 87, 208, 0.12)' }]}>
                <Ionicons name="document-attach-outline" size={22} color={Colors.primary} />
              </View>
              <View>
                <Text style={[styles.actionOptionTitle, { color: colors.foreground }]}>Upload File</Text>
                <Text style={[styles.actionOptionSub, { color: colors.mutedForeground }]}>
                  Documents, PDFs, backups & archives
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.actionSheetOption} onPress={handlePickImage}>
              <View style={[styles.actionOptionIcon, { backgroundColor: 'rgba(229, 9, 20, 0.12)' }]}>
                <Ionicons name="images-outline" size={22} color="#E50914" />
              </View>
              <View>
                <Text style={[styles.actionOptionTitle, { color: colors.foreground }]}>Photos & Videos</Text>
                <Text style={[styles.actionOptionSub, { color: colors.mutedForeground }]}>
                  Upload media straight to your cloud
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionSheetOption}
              onPress={() => {
                setShowActionMenu(false);
                setShowCreateFolder(true);
              }}
            >
              <View style={[styles.actionOptionIcon, { backgroundColor: 'rgba(22, 163, 74, 0.12)' }]}>
                <Ionicons name="folder-outline" size={22} color="#16A34A" />
              </View>
              <View>
                <Text style={[styles.actionOptionTitle, { color: colors.foreground }]}>New Folder</Text>
                <Text style={[styles.actionOptionSub, { color: colors.mutedForeground }]}>
                  Organize your files cleanly
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Create Folder Modal */}
      <Modal visible={showCreateFolder} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.modalHeading, { color: colors.foreground }]}>New Folder</Text>
            <TextInput
              style={[styles.textInput, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]}
              placeholder="Folder Name"
              placeholderTextColor={colors.mutedForeground}
              value={newFolderName}
              onChangeText={setNewFolderName}
              autoFocus
            />
            <View style={styles.modalButtonsRow}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowCreateFolder(false)}>
                <Text style={{ color: colors.mutedForeground, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.confirmBtn, { backgroundColor: Colors.primary }]} onPress={handleCreateFolder}>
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
  topBar: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 8, alignItems: 'center', gap: 10 },
  searchWrapper: { flex: 1, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 24, paddingHorizontal: 14, height: 46 },
  searchInput: { flex: 1, fontSize: 14 },
  viewModeBtn: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  breadcrumbBar: { paddingHorizontal: 16, paddingVertical: 6 },
  breadcrumbItem: { flexDirection: 'row', alignItems: 'center' },
  breadcrumbText: { fontSize: 13 },
  uploadBanner: { marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 10, borderWidth: 1 },
  uploadText: { fontSize: 12, fontWeight: '600' },
  uploadPercent: { fontSize: 12, fontWeight: '700' },
  progressBarTrack: { height: 6, backgroundColor: 'rgba(0,0,0,0.1)', borderRadius: 3, overflow: 'hidden' },
  progressBarFill: { height: '100%', backgroundColor: '#0B57D0' },
  centerContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyTitle: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  emptySub: { fontSize: 12, textAlign: 'center' },
  emptyBackBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, borderWidth: 1 },
  emptyBackBtnText: { fontSize: 13, fontWeight: '600' },
  listContent: { padding: 16, paddingBottom: 90 },
  listCard: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 12, borderWidth: 1, marginBottom: 8 },
  gridCard: { flex: 1, margin: 4, padding: 12, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  folderIconWrapper: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  fileIconWrapper: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  itemTitle: { fontSize: 14, fontWeight: '600' },
  itemSub: { fontSize: 11 },
  tierBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  tierBadgeText: { fontSize: 9, fontWeight: '700' },
  fab: { position: 'absolute', right: 20, bottom: 20, width: 56, height: 56, borderRadius: 16, backgroundColor: '#C2E7FF', alignItems: 'center', justifyContent: 'center', shadowColor: '#000000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 8, elevation: 6 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 20 },
  modalBox: { borderRadius: 16, padding: 20, borderWidth: 1 },
  modalHeading: { fontSize: 18, fontWeight: '800', marginBottom: 12 },
  textInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 10 },
  modalButtonsRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 12 },
  cancelBtn: { paddingVertical: 10, paddingHorizontal: 14 },
  confirmBtn: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 10 },
  actionSheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24, position: 'absolute', bottom: 0, left: 0, right: 0 },
  actionSheetTitle: { fontSize: 17, fontWeight: '800', marginBottom: 16 },
  actionSheetOption: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  actionOptionIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  actionOptionTitle: { fontSize: 15, fontWeight: '700' },
  actionOptionSub: { fontSize: 12 },
});
