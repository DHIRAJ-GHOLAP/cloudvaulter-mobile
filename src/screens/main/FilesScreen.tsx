import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Modal,
  Pressable,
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
import { DriveSearchHeader } from '../../components/DriveChrome';

interface PathSegment {
  id: string | undefined;
  name: string;
}

export default function FilesScreen({ navigation, route }: any) {
  const { colors, isDark } = useTheme();

  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [path, setPath] = useState<PathSegment[]>([{ id: undefined, name: 'My Drive' }]);

  const [files, setFiles] = useState<any[]>([]);
  const [folders, setFolders] = useState<any[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [showActionMenu, setShowActionMenu] = useState(false);
  const [menuItem, setMenuItem] = useState<any | null>(null);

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
    } else if (route.params?.openPhotos) {
      handlePickImage();
      navigation.setParams({ openPhotos: null });
    } else if (route.params?.openNewFolder) {
      setShowCreateFolder(true);
      navigation.setParams({ openNewFolder: null });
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
        text1: 'Uploaded to My Drive',
        text2: name,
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
    setMenuItem(null);
    Alert.alert(
      'Move to trash?',
      `Delete this ${isFolder ? 'folder' : 'file'} permanently?`,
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
    setMenuItem(null);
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
          Toast.show({ type: 'success', text1: 'Link copied' });
        }
      }
    } catch (err: any) {
      Alert.alert('Share Failed', err?.response?.data?.detail || err?.message || 'Could not generate share link.');
    }
  };

  const handleArchiveFile = async (file: any) => {
    setMenuItem(null);
    const fileId = file.id || file._id;
    try {
      await filesApi.archiveFile(fileId);
      await loadFiles(true);
      Toast.show({
        type: 'success',
        text1: 'Moved to Archive tier',
        text2: file.filename || file.name,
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
    setMenuItem(null);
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

  const mutedText = isDark ? '#9AA0A6' : '#5F6368';
  const dividerColor = isDark ? '#2A2B2E' : '#E1E3E1';
  const folderFill = isDark ? '#9AA0A6' : '#5F6368';
  const gridCardBg = isDark ? '#1E1F20' : '#F0F4F9';
  const activeBlue = isDark ? '#A8C7FA' : '#0B57D0';
  const fabBg = isDark ? '#004A77' : '#C2E7FF';
  const fabFg = isDark ? '#C2E7FF' : '#001D35';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Floating Google Drive Android Search Pill */}
      <DriveSearchHeader
        navigation={navigation}
        activeRoute="Files"
        searchQuery={searchQuery}
        onChangeSearch={setSearchQuery}
      />

      {/* Google Drive "My Drive" Header + Selection / View Switcher */}
      <View style={[styles.driveSubHeader, { borderBottomColor: dividerColor }]}>
        {selectionMode ? (
          <View style={styles.selectionBar}>
            <TouchableOpacity
              onPress={() => {
                setSelectionMode(false);
                setSelectedIds(new Set());
              }}
              style={{ marginRight: 12 }}
            >
              <Ionicons name="close" size={22} color={colors.foreground} />
            </TouchableOpacity>
            <Text style={[styles.selectionTitle, { color: colors.foreground }]}>
              {selectedIds.size} selected
            </Text>
            <TouchableOpacity onPress={handleBatchDelete} style={{ padding: 6 }}>
              <Ionicons name="trash-outline" size={21} color="#DC2626" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.titleTabStrip}>
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={path}
              keyExtractor={(_, idx) => String(idx)}
              renderItem={({ item, index }) => {
                const isLast = index === path.length - 1;
                return (
                  <TouchableOpacity
                    style={styles.breadcrumbBtn}
                    onPress={() => navigateToBreadcrumb(index)}
                  >
                    <Text
                      style={[
                        styles.breadcrumbLabel,
                        {
                          color: isLast ? colors.foreground : mutedText,
                          fontWeight: isLast ? '600' : '400',
                        },
                      ]}
                    >
                      {item.name}
                    </Text>
                    {!isLast ? (
                      <Ionicons name="chevron-forward" size={16} color={mutedText} style={{ marginHorizontal: 4 }} />
                    ) : null}
                  </TouchableOpacity>
                );
              }}
            />
            <TouchableOpacity
              onPress={() => setViewMode(viewMode === 'list' ? 'grid' : 'list')}
              style={styles.viewToggleBtn}
            >
              <Ionicons
                name={viewMode === 'list' ? 'grid-outline' : 'list-outline'}
                size={20}
                color={mutedText}
              />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Active Upload Progress */}
      {uploading ? (
        <View style={[styles.uploadStrip, { backgroundColor: gridCardBg, borderBottomColor: dividerColor }]}>
          <View style={styles.uploadStripRow}>
            <Text style={[styles.uploadLabel, { color: colors.foreground }]}>Uploading to My Drive...</Text>
            <Text style={[styles.uploadPercent, { color: activeBlue }]}>{uploadProgress}%</Text>
          </View>
          <View style={[styles.progressTrack, { backgroundColor: isDark ? '#3C4043' : '#E1E3E1' }]}>
            <View style={[styles.progressFill, { width: `${uploadProgress}%`, backgroundColor: activeBlue }]} />
          </View>
        </View>
      ) : null}

      {/* File & Folder List / Grid */}
      {loading && !refreshing ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={activeBlue} />
        </View>
      ) : allItems.length === 0 ? (
        <View style={styles.centerContainer}>
          <Ionicons name="folder-outline" size={56} color={folderFill} style={{ marginBottom: 12 }} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
            {searchQuery
              ? 'No items found'
              : path.length > 1
              ? `Folder "${path[path.length - 1]?.name}" is empty`
              : 'My Drive is empty'}
          </Text>
          <Text style={[styles.emptySub, { color: mutedText }]}>
            {searchQuery ? 'Try a different search term' : 'Tap + to create a folder or upload files'}
          </Text>
          {path.length > 1 ? (
            <TouchableOpacity
              style={[styles.emptyBackBtn, { borderColor: dividerColor }]}
              onPress={() => navigateToBreadcrumb(path.length - 2)}
            >
              <Ionicons name="arrow-back" size={16} color={activeBlue} />
              <Text style={[styles.emptyBackBtnText, { color: activeBlue }]}>Back</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : (
        <FlatList
          key={viewMode}
          data={allItems}
          keyExtractor={(item, idx) => item.id || item._id || String(idx)}
          numColumns={viewMode === 'grid' ? 2 : 1}
          columnWrapperStyle={viewMode === 'grid' ? { paddingHorizontal: 14, gap: 10 } : undefined}
          contentContainerStyle={{ paddingBottom: 96, paddingTop: viewMode === 'grid' ? 10 : 4 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={activeBlue}
              colors={[activeBlue]}
            />
          }
          renderItem={({ item }) => {
            if (item.isFolder) {
              if (viewMode === 'grid') {
                return (
                  <TouchableOpacity
                    style={[styles.gridFolderCard, { backgroundColor: gridCardBg }]}
                    onPress={() => navigateIntoFolder(item)}
                    activeOpacity={0.78}
                  >
                    <Ionicons name="folder" size={22} color={folderFill} style={{ marginRight: 10 }} />
                    <Text style={[styles.gridTitle, { color: colors.foreground }]} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <TouchableOpacity
                      onPress={() => setMenuItem(item)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="ellipsis-vertical" size={16} color={mutedText} />
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              }

              return (
                <TouchableOpacity
                  style={styles.driveRow}
                  onPress={() => navigateIntoFolder(item)}
                  activeOpacity={0.7}
                >
                  <View style={styles.leadingSlot}>
                    <Ionicons name="folder" size={24} color={folderFill} />
                    {item.is_shared ? (
                      <Ionicons
                        name="globe"
                        size={11}
                        color={activeBlue}
                        style={styles.sharedBadge}
                      />
                    ) : null}
                  </View>
                  <View style={styles.rowBody}>
                    <Text style={[styles.rowTitle, { color: colors.foreground }]} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={[styles.rowSub, { color: mutedText }]} numberOfLines={1}>
                      Folder · {formatDate(item.createdAt || item.created_at)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setMenuItem(item)}
                    style={styles.moreBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="ellipsis-vertical" size={18} color={mutedText} />
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            }

            const fileId = item.id || item._id;
            const type = item.content_type || item.contentType || item.type || '';
            const iconName = getFileIcon(type);
            const iconColor = getFileColor(type);
            const isSelected = selectedIds.has(fileId);
            const tier = (item.storage_tier || 'HOT').toUpperCase();

            if (viewMode === 'grid') {
              return (
                <TouchableOpacity
                  style={[
                    styles.gridFileCard,
                    { backgroundColor: isSelected ? fabBg : gridCardBg },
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
                  activeOpacity={0.78}
                >
                  <View style={styles.gridCardHeader}>
                    <Ionicons name={iconName as any} size={17} color={iconColor} />
                    <Text style={[styles.gridTitle, { color: colors.foreground }]} numberOfLines={1}>
                      {item.filename || item.name || 'Untitled'}
                    </Text>
                    <TouchableOpacity
                      onPress={() => setMenuItem(item)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="ellipsis-vertical" size={16} color={mutedText} />
                    </TouchableOpacity>
                  </View>
                  <View style={[styles.gridPreviewBox, { backgroundColor: isDark ? '#131314' : '#FFFFFF' }]}>
                    <Ionicons name={iconName as any} size={36} color={iconColor} />
                  </View>
                  <Text style={[styles.gridMeta, { color: mutedText }]} numberOfLines={1}>
                    {formatBytes(item.size || 0)}{tier === 'ARCHIVE' ? ' · Archive' : ''}
                  </Text>
                </TouchableOpacity>
              );
            }

            return (
              <TouchableOpacity
                style={[
                  styles.driveRow,
                  isSelected && { backgroundColor: isDark ? 'rgba(0,74,119,0.55)' : 'rgba(194,231,255,0.65)' },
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
                <View style={styles.leadingSlot}>
                  {isSelected ? (
                    <Ionicons name="checkmark-circle" size={24} color={activeBlue} />
                  ) : (
                    <Ionicons name={iconName as any} size={24} color={iconColor} />
                  )}
                </View>
                <View style={styles.rowBody}>
                  <Text style={[styles.rowTitle, { color: colors.foreground }]} numberOfLines={1}>
                    {item.filename || item.name || 'Untitled'}
                  </Text>
                  <Text style={[styles.rowSub, { color: mutedText }]} numberOfLines={1}>
                    {formatBytes(item.size || 0)} · {formatDate(item.uploadedAt || item.createdAt)}{tier === 'ARCHIVE' ? ' · Archive' : ''}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setMenuItem(item)}
                  style={styles.moreBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="ellipsis-vertical" size={18} color={mutedText} />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* Google Drive M3 Rounded-Square FAB */}
      <TouchableOpacity
        style={[styles.fab, { backgroundColor: fabBg }]}
        onPress={() => setShowActionMenu(true)}
        activeOpacity={0.9}
      >
        <Ionicons name="add" size={28} color={fabFg} />
      </TouchableOpacity>

      {/* Google Drive "Create new" Bottom Sheet */}
      <Modal
        visible={showActionMenu}
        transparent
        animationType="fade"
        onRequestClose={() => setShowActionMenu(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setShowActionMenu(false)}>
          <Pressable style={[styles.bottomSheet, { backgroundColor: isDark ? '#1E1F20' : '#FFFFFF' }]}>
            <Text style={[styles.createTitle, { color: colors.foreground }]}>Create new</Text>
            <View style={styles.createGrid}>
              <TouchableOpacity
                style={styles.createGridItem}
                onPress={() => {
                  setShowActionMenu(false);
                  setShowCreateFolder(true);
                }}
              >
                <View style={[styles.createCircle, { backgroundColor: gridCardBg }]}>
                  <Ionicons name="folder-outline" size={24} color={mutedText} />
                </View>
                <Text style={[styles.createItemLabel, { color: colors.foreground }]}>Folder</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.createGridItem} onPress={handlePickDocument}>
                <View style={[styles.createCircle, { backgroundColor: gridCardBg }]}>
                  <Ionicons name="cloud-upload-outline" size={24} color={mutedText} />
                </View>
                <Text style={[styles.createItemLabel, { color: colors.foreground }]}>Upload</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.createGridItem} onPress={handlePickImage}>
                <View style={[styles.createCircle, { backgroundColor: gridCardBg }]}>
                  <Ionicons name="images-outline" size={24} color={mutedText} />
                </View>
                <Text style={[styles.createItemLabel, { color: colors.foreground }]}>Media</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Item Overflow Action Bottom Sheet */}
      <Modal
        visible={!!menuItem}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuItem(null)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setMenuItem(null)}>
          <Pressable style={[styles.bottomSheet, { backgroundColor: isDark ? '#1E1F20' : '#FFFFFF' }]}>
            {menuItem ? (
              menuItem.isFolder ? (
                <>
                  <View style={[styles.sheetHeader, { borderBottomColor: dividerColor }]}>
                    <Ionicons name="folder" size={22} color={folderFill} style={{ marginRight: 12 }} />
                    <Text style={[styles.sheetTitle, { color: colors.foreground }]} numberOfLines={1}>
                      {menuItem.name}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.sheetAction}
                    onPress={() => {
                      const f = menuItem;
                      setMenuItem(null);
                      navigateIntoFolder(f);
                    }}
                  >
                    <Ionicons name="folder-open-outline" size={21} color={mutedText} style={styles.sheetActionIcon} />
                    <Text style={[styles.sheetActionText, { color: colors.foreground }]}>Open</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.sheetAction} onPress={() => handleToggleShareFolder(menuItem)}>
                    <Ionicons
                      name={menuItem.is_shared ? 'link' : 'share-social-outline'}
                      size={21}
                      color={mutedText}
                      style={styles.sheetActionIcon}
                    />
                    <Text style={[styles.sheetActionText, { color: colors.foreground }]}>
                      {menuItem.is_shared ? 'Disable public link' : 'Share & copy link'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.sheetAction}
                    onPress={() => handleDeleteItem(menuItem.id || menuItem._id, true)}
                  >
                    <Ionicons name="trash-outline" size={21} color="#DC2626" style={styles.sheetActionIcon} />
                    <Text style={[styles.sheetActionText, { color: '#DC2626' }]}>Delete folder</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <View style={[styles.sheetHeader, { borderBottomColor: dividerColor }]}>
                    <Ionicons
                      name={getFileIcon(menuItem.content_type || menuItem.type || '') as any}
                      size={22}
                      color={getFileColor(menuItem.content_type || menuItem.type || '')}
                      style={{ marginRight: 12 }}
                    />
                    <Text style={[styles.sheetTitle, { color: colors.foreground }]} numberOfLines={1}>
                      {menuItem.filename || menuItem.name || 'Untitled'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.sheetAction}
                    onPress={() => {
                      const f = menuItem;
                      setMenuItem(null);
                      navigation.navigate('FilePreview', { file: f });
                    }}
                  >
                    <Ionicons name="eye-outline" size={21} color={mutedText} style={styles.sheetActionIcon} />
                    <Text style={[styles.sheetActionText, { color: colors.foreground }]}>Open preview</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.sheetAction} onPress={() => handleShareFile(menuItem)}>
                    <Ionicons name="share-social-outline" size={21} color={mutedText} style={styles.sheetActionIcon} />
                    <Text style={[styles.sheetActionText, { color: colors.foreground }]}>Share / Download</Text>
                  </TouchableOpacity>
                  {(menuItem.storage_tier || 'HOT').toUpperCase() !== 'ARCHIVE' ? (
                    <TouchableOpacity style={styles.sheetAction} onPress={() => handleArchiveFile(menuItem)}>
                      <Ionicons name="archive-outline" size={21} color={mutedText} style={styles.sheetActionIcon} />
                      <Text style={[styles.sheetActionText, { color: colors.foreground }]}>Move to Archive tier</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    style={styles.sheetAction}
                    onPress={() => handleDeleteItem(menuItem.id || menuItem._id, false)}
                  >
                    <Ionicons name="trash-outline" size={21} color="#DC2626" style={styles.sheetActionIcon} />
                    <Text style={[styles.sheetActionText, { color: '#DC2626' }]}>Delete permanently</Text>
                  </TouchableOpacity>
                </>
              )
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Google Drive New Folder Dialog */}
      <Modal visible={showCreateFolder} transparent animationType="fade" onRequestClose={() => setShowCreateFolder(false)}>
        <View style={styles.dialogOverlay}>
          <View style={[styles.dialogBox, { backgroundColor: isDark ? '#282A2C' : '#FFFFFF' }]}>
            <Text style={[styles.dialogTitle, { color: colors.foreground }]}>New folder</Text>
            <TextInput
              style={[
                styles.dialogInput,
                { borderColor: activeBlue, color: colors.foreground, backgroundColor: isDark ? '#1E1F20' : '#FFFFFF' },
              ]}
              placeholder="Untitled folder"
              placeholderTextColor={mutedText}
              value={newFolderName}
              onChangeText={setNewFolderName}
              autoFocus
            />
            <View style={styles.dialogActions}>
              <TouchableOpacity style={styles.dialogTextBtn} onPress={() => setShowCreateFolder(false)}>
                <Text style={{ color: activeBlue, fontWeight: '600', fontSize: 14 }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.dialogTextBtn} onPress={handleCreateFolder}>
                <Text style={{ color: activeBlue, fontWeight: '600', fontSize: 14 }}>Create</Text>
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
  driveSubHeader: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 4,
  },
  titleTabStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectionBar: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  selectionTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '500',
  },
  breadcrumbBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 2,
  },
  breadcrumbLabel: {
    fontSize: 16,
  },
  viewToggleBtn: {
    padding: 4,
    marginLeft: 8,
  },
  uploadStrip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  uploadStripRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  uploadLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  uploadPercent: {
    fontSize: 13,
    fontWeight: '600',
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '500',
    marginBottom: 4,
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
  },
  emptyBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  emptyBackBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  driveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  leadingSlot: {
    width: 34,
    alignItems: 'flex-start',
    justifyContent: 'center',
    marginRight: 10,
    position: 'relative',
  },
  sharedBadge: {
    position: 'absolute',
    right: 6,
    bottom: -1,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '400',
  },
  rowSub: {
    fontSize: 12,
    marginTop: 2,
  },
  moreBtn: {
    padding: 6,
  },
  gridFolderCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderRadius: 12,
    marginBottom: 10,
  },
  gridFileCard: {
    flex: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 10,
  },
  gridCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 6,
  },
  gridTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
  },
  gridPreviewBox: {
    height: 104,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  gridMeta: {
    fontSize: 11,
  },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.42)',
    justifyContent: 'flex-end',
  },
  bottomSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 28,
    paddingTop: 12,
  },
  createTitle: {
    fontSize: 16,
    fontWeight: '500',
    textAlign: 'center',
    paddingVertical: 12,
  },
  createGrid: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  createGridItem: {
    alignItems: 'center',
    width: 88,
  },
  createCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  createItemLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '500',
    flex: 1,
  },
  sheetAction: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  sheetActionIcon: {
    marginRight: 16,
  },
  sheetActionText: {
    fontSize: 15,
  },
  dialogOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'center',
    padding: 24,
  },
  dialogBox: {
    borderRadius: 24,
    padding: 24,
  },
  dialogTitle: {
    fontSize: 20,
    fontWeight: '500',
    marginBottom: 16,
  },
  dialogInput: {
    borderWidth: 1.5,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    marginBottom: 20,
  },
  dialogActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 16,
  },
  dialogTextBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
});
