import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  Pressable,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-toast-message';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { dashboardApi, walletApi, filesApi, authApi } from '../../lib/api';
import { formatBytes, formatCurrency, formatDate, getFileIcon, getFileColor } from '../../lib/utils';
import { DriveSearchHeader } from '../../components/DriveChrome';

export default function DashboardScreen({ navigation }: any) {
  const { colors, isDark } = useTheme();
  const { user, refreshUser } = useAuth();

  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'suggested' | 'activity'>('suggested');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [searchQuery, setSearchQuery] = useState('');

  const [stats, setStats] = useState({
    totalFiles: 0,
    storageUsedBytes: 0,
    walletBalance: 0,
    apiCalls: 0,
  });
  const [recentFiles, setRecentFiles] = useState<any[]>([]);
  const [folders, setFolders] = useState<any[]>([]);

  const [menuFile, setMenuFile] = useState<any | null>(null);
  const [createSheetOpen, setCreateSheetOpen] = useState(false);

  const loadData = async () => {
    try {
      const [dashRes, walletRes, filesRes] = await Promise.allSettled([
        dashboardApi.getStats(),
        walletApi.getBalance(),
        filesApi.list(),
      ]);

      const dashData = dashRes.status === 'fulfilled' ? dashRes.value : null;
      const walletData = walletRes.status === 'fulfilled' ? walletRes.value : null;
      const filesData = filesRes.status === 'fulfilled' ? filesRes.value : null;

      setStats({
        totalFiles: dashData?.total_files ?? dashData?.fileCount ?? filesData?.files?.length ?? 0,
        storageUsedBytes: dashData?.storage_used ?? dashData?.totalStorage ?? 0,
        walletBalance: walletData?.balance ?? user?.walletBalance ?? 0,
        apiCalls: dashData?.api_calls ?? dashData?.apiCalls ?? 0,
      });

      if (filesData?.files) {
        setRecentFiles(filesData.files.slice(0, 25));
      }
      if (filesData?.folders) {
        setFolders(filesData.folders.slice(0, 10));
      }
    } catch (error) {
      console.warn('Dashboard data fetch error', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([loadData(), refreshUser()]);
    setRefreshing(false);
  }, []);

  const handleCopyFileLink = async (file: any) => {
    setMenuFile(null);
    try {
      const res = await filesApi.getSignedUrl(file.key || file.id || file._id, 'download');
      if (res?.url) {
        await Clipboard.setStringAsync(res.url);
        Toast.show({ type: 'success', text1: 'Link copied' });
      }
    } catch (err: any) {
      Alert.alert('Share Failed', err?.response?.data?.detail || err?.message || 'Could not generate link.');
    }
  };

  const handleDeleteFile = (file: any) => {
    setMenuFile(null);
    const id = file.id || file._id;
    Alert.alert('Move to trash?', `Delete "${file.filename || file.name}" permanently?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await filesApi.delete(id);
            await loadData();
            Toast.show({ type: 'success', text1: 'File deleted' });
          } catch (err: any) {
            Alert.alert('Delete Failed', err?.message || 'Could not delete file.');
          }
        },
      },
    ]);
  };

  const q = searchQuery.trim().toLowerCase();
  const visibleFolders = folders.filter((f) => (f.name || '').toLowerCase().includes(q));
  const visibleFiles = recentFiles.filter((f) => (f.filename || f.name || '').toLowerCase().includes(q));

  const mutedText = isDark ? '#9AA0A6' : '#5F6368';
  const dividerColor = isDark ? '#2A2B2E' : '#E1E3E1';
  const folderFill = isDark ? '#9AA0A6' : '#5F6368';
  const gridCardBg = isDark ? '#1E1F20' : '#F0F4F9';
  const fabBg = isDark ? '#004A77' : '#C2E7FF';
  const fabFg = isDark ? '#C2E7FF' : '#001D35';
  const activeTabBlue = isDark ? '#A8C7FA' : '#0B57D0';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Google Drive Android Search Bar */}
      <DriveSearchHeader
        navigation={navigation}
        activeRoute="Dashboard"
        searchQuery={searchQuery}
        onChangeSearch={setSearchQuery}
      />

      {/* Google Drive Android Suggested | Activity Tabs */}
      <View style={[styles.tabsRow, { borderBottomColor: dividerColor }]}>
        <TouchableOpacity
          style={styles.tabBtn}
          onPress={() => setActiveTab('suggested')}
          activeOpacity={0.75}
        >
          <Text
            style={[
              styles.tabLabel,
              { color: activeTab === 'suggested' ? activeTabBlue : mutedText },
            ]}
          >
            Suggested
          </Text>
          {activeTab === 'suggested' ? (
            <View style={[styles.tabIndicator, { backgroundColor: activeTabBlue }]} />
          ) : null}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.tabBtn}
          onPress={() => setActiveTab('activity')}
          activeOpacity={0.75}
        >
          <Text
            style={[
              styles.tabLabel,
              { color: activeTab === 'activity' ? activeTabBlue : mutedText },
            ]}
          >
            Activity
          </Text>
          {activeTab === 'activity' ? (
            <View style={[styles.tabIndicator, { backgroundColor: activeTabBlue }]} />
          ) : null}
        </TouchableOpacity>
      </View>

      {/* Email Verification Warning Strip if needed */}
      {user && user.email_verified === false ? (
        <TouchableOpacity
          style={[styles.verifyStrip, { backgroundColor: isDark ? '#3B2E14' : '#FEF7E0', borderBottomColor: dividerColor }]}
          onPress={async () => {
            try {
              if (user?.email) {
                await authApi.resendVerification(user.email);
                Toast.show({ type: 'success', text1: 'Verification Email Sent', text2: user.email });
              }
            } catch {}
          }}
        >
          <Ionicons name="information-circle-outline" size={18} color={isDark ? '#FDD663' : '#B06000'} style={{ marginRight: 8 }} />
          <Text style={{ fontSize: 13, color: isDark ? '#FDD663' : '#B06000', flex: 1 }}>
            Email unverified · Tap to resend verification link
          </Text>
        </TouchableOpacity>
      ) : null}

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 96 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={activeTabBlue}
            colors={[activeTabBlue]}
          />
        }
      >
        {/* Subheader bar: sort + list/grid switcher */}
        <View style={styles.subHeader}>
          <Text style={[styles.sortLabel, { color: mutedText }]}>
            {activeTab === 'suggested' ? 'Last modified ↓' : 'Recent activity'}
          </Text>
          {activeTab === 'suggested' ? (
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
          ) : null}
        </View>

        {loading && !refreshing ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={activeTabBlue} />
          </View>
        ) : activeTab === 'suggested' ? (
          visibleFolders.length === 0 && visibleFiles.length === 0 ? (
            <View style={styles.centerState}>
              <Ionicons name="folder-open-outline" size={56} color={mutedText} />
              <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
                {q ? 'No matching files in Drive' : 'Your Drive is empty'}
              </Text>
              <Text style={[styles.emptySub, { color: mutedText }]}>
                {q ? 'Try a different search term' : 'Tap + to upload files or create a folder'}
              </Text>
            </View>
          ) : viewMode === 'list' ? (
            <View>
              {/* Folders in flat Drive list */}
              {visibleFolders.map((folder) => (
                <TouchableOpacity
                  key={`f_${folder.id || folder._id}`}
                  style={styles.driveRow}
                  onPress={() => navigation.navigate('Files')}
                  activeOpacity={0.7}
                >
                  <Ionicons name="folder" size={24} color={folderFill} style={styles.rowLeadingIcon} />
                  <View style={styles.rowBody}>
                    <Text style={[styles.rowTitle, { color: colors.foreground }]} numberOfLines={1}>
                      {folder.name}
                    </Text>
                    <Text style={[styles.rowSub, { color: mutedText }]} numberOfLines={1}>
                      Folder · {formatDate(folder.createdAt || folder.created_at)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.moreBtn}
                    onPress={() => navigation.navigate('Files')}
                  >
                    <Ionicons name="ellipsis-vertical" size={18} color={mutedText} />
                  </TouchableOpacity>
                </TouchableOpacity>
              ))}

              {/* Suggested Files in flat Drive list */}
              {visibleFiles.map((file) => {
                const type = file.contentType || file.content_type || '';
                const name = file.filename || file.name || 'Untitled';
                return (
                  <TouchableOpacity
                    key={file.id || file._id}
                    style={styles.driveRow}
                    onPress={() => navigation.navigate('FilePreview', { file })}
                    activeOpacity={0.7}
                  >
                    <Ionicons
                      name={getFileIcon(type) as any}
                      size={24}
                      color={getFileColor(type)}
                      style={styles.rowLeadingIcon}
                    />
                    <View style={styles.rowBody}>
                      <Text style={[styles.rowTitle, { color: colors.foreground }]} numberOfLines={1}>
                        {name}
                      </Text>
                      <Text style={[styles.rowSub, { color: mutedText }]} numberOfLines={1}>
                        Modified {formatDate(file.updatedAt || file.uploadedAt || file.createdAt)} · {formatBytes(file.size)}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.moreBtn}
                      onPress={() => setMenuFile(file)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="ellipsis-vertical" size={18} color={mutedText} />
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <View style={styles.gridWrap}>
              {visibleFolders.map((folder) => (
                <TouchableOpacity
                  key={`gf_${folder.id || folder._id}`}
                  style={[styles.folderChipCard, { backgroundColor: gridCardBg }]}
                  onPress={() => navigation.navigate('Files')}
                  activeOpacity={0.75}
                >
                  <Ionicons name="folder" size={20} color={folderFill} style={{ marginRight: 10 }} />
                  <Text style={[styles.gridTitle, { color: colors.foreground, flex: 1 }]} numberOfLines={1}>
                    {folder.name}
                  </Text>
                </TouchableOpacity>
              ))}

              <View style={styles.gridRowContainer}>
                {visibleFiles.map((file) => {
                  const type = file.contentType || file.content_type || '';
                  const name = file.filename || file.name || 'Untitled';
                  return (
                    <TouchableOpacity
                      key={`g_${file.id || file._id}`}
                      style={[styles.fileGridCard, { backgroundColor: gridCardBg }]}
                      onPress={() => navigation.navigate('FilePreview', { file })}
                      activeOpacity={0.78}
                    >
                      <View style={styles.gridCardHeader}>
                        <Ionicons name={getFileIcon(type) as any} size={17} color={getFileColor(type)} />
                        <Text style={[styles.gridTitle, { color: colors.foreground }]} numberOfLines={1}>
                          {name}
                        </Text>
                        <TouchableOpacity onPress={() => setMenuFile(file)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                          <Ionicons name="ellipsis-vertical" size={16} color={mutedText} />
                        </TouchableOpacity>
                      </View>
                      <View style={[styles.gridPreviewBox, { backgroundColor: isDark ? '#131314' : '#FFFFFF' }]}>
                        <Ionicons name={getFileIcon(type) as any} size={36} color={getFileColor(type)} />
                      </View>
                      <Text style={[styles.gridMeta, { color: mutedText }]} numberOfLines={1}>
                        {formatBytes(file.size)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )
        ) : (
          /* Activity Tab */
          <View style={styles.activityList}>
            <TouchableOpacity
              style={[styles.activityCard, { backgroundColor: gridCardBg }]}
              onPress={() => navigation.navigate('Billing')}
              activeOpacity={0.8}
            >
              <View style={styles.activityTop}>
                <Ionicons name="cloud-done-outline" size={20} color={activeTabBlue} style={{ marginRight: 10 }} />
                <Text style={[styles.activityCardTitle, { color: colors.foreground }]}>Storage & Wallet Summary</Text>
              </View>
              <Text style={[styles.activityCardSub, { color: mutedText }]}>
                {formatBytes(stats.storageUsedBytes)} stored across {stats.totalFiles} files · Balance {formatCurrency(stats.walletBalance)}
              </Text>
              <Text style={[styles.activityLink, { color: activeTabBlue }]}>Manage storage</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.activityCard, { backgroundColor: gridCardBg }]}
              onPress={() => navigation.navigate('Developer')}
              activeOpacity={0.8}
            >
              <View style={styles.activityTop}>
                <Ionicons name="code-slash-outline" size={20} color={activeTabBlue} style={{ marginRight: 10 }} />
                <Text style={[styles.activityCardTitle, { color: colors.foreground }]}>Developer API Requests</Text>
              </View>
              <Text style={[styles.activityCardSub, { color: mutedText }]}>
                {stats.apiCalls.toLocaleString()} total API calls recorded on this account
              </Text>
            </TouchableOpacity>

            {visibleFiles.slice(0, 10).map((file) => {
              const type = file.contentType || file.content_type || '';
              const name = file.filename || file.name || 'Untitled';
              return (
                <TouchableOpacity
                  key={`act_${file.id || file._id}`}
                  style={[styles.activityCard, { backgroundColor: gridCardBg }]}
                  onPress={() => navigation.navigate('FilePreview', { file })}
                  activeOpacity={0.8}
                >
                  <View style={styles.activityTop}>
                    <Ionicons name={getFileIcon(type) as any} size={20} color={getFileColor(type)} style={{ marginRight: 10 }} />
                    <Text style={[styles.activityCardTitle, { color: colors.foreground }]} numberOfLines={1}>
                      {name}
                    </Text>
                  </View>
                  <Text style={[styles.activityCardSub, { color: mutedText }]}>
                    You uploaded · {formatDate(file.uploadedAt || file.createdAt)} · {formatBytes(file.size)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Google Drive M3 Rounded-Square FAB */}
      <TouchableOpacity
        style={[styles.fab, { backgroundColor: fabBg }]}
        onPress={() => setCreateSheetOpen(true)}
        activeOpacity={0.88}
      >
        <Ionicons name="add" size={28} color={fabFg} />
      </TouchableOpacity>

      {/* File Overflow Action Bottom Sheet */}
      <Modal
        visible={!!menuFile}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuFile(null)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setMenuFile(null)}>
          <Pressable style={[styles.bottomSheet, { backgroundColor: isDark ? '#1E1F20' : '#FFFFFF' }]}>
            {menuFile ? (
              <>
                <View style={[styles.sheetHeader, { borderBottomColor: dividerColor }]}>
                  <Ionicons
                    name={getFileIcon(menuFile.contentType || menuFile.content_type || '') as any}
                    size={22}
                    color={getFileColor(menuFile.contentType || menuFile.content_type || '')}
                    style={{ marginRight: 12 }}
                  />
                  <Text style={[styles.sheetTitle, { color: colors.foreground }]} numberOfLines={1}>
                    {menuFile.filename || menuFile.name}
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.sheetAction}
                  onPress={() => {
                    const target = menuFile;
                    setMenuFile(null);
                    navigation.navigate('FilePreview', { file: target });
                  }}
                >
                  <Ionicons name="eye-outline" size={21} color={mutedText} style={styles.sheetActionIcon} />
                  <Text style={[styles.sheetActionText, { color: colors.foreground }]}>Open preview</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.sheetAction} onPress={() => handleCopyFileLink(menuFile)}>
                  <Ionicons name="link-outline" size={21} color={mutedText} style={styles.sheetActionIcon} />
                  <Text style={[styles.sheetActionText, { color: colors.foreground }]}>Copy link</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.sheetAction} onPress={() => handleDeleteFile(menuFile)}>
                  <Ionicons name="trash-outline" size={21} color="#DC2626" style={styles.sheetActionIcon} />
                  <Text style={[styles.sheetActionText, { color: '#DC2626' }]}>Delete permanently</Text>
                </TouchableOpacity>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Google Drive "+ Create new" Bottom Sheet */}
      <Modal
        visible={createSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCreateSheetOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setCreateSheetOpen(false)}>
          <Pressable style={[styles.bottomSheet, { backgroundColor: isDark ? '#1E1F20' : '#FFFFFF' }]}>
            <Text style={[styles.createTitle, { color: colors.foreground }]}>Create new</Text>
            <View style={styles.createGrid}>
              <TouchableOpacity
                style={styles.createGridItem}
                onPress={() => {
                  setCreateSheetOpen(false);
                  navigation.navigate('Files', { openNewFolder: true });
                }}
              >
                <View style={[styles.createCircle, { backgroundColor: gridCardBg }]}>
                  <Ionicons name="folder-outline" size={24} color={mutedText} />
                </View>
                <Text style={[styles.createItemLabel, { color: colors.foreground }]}>Folder</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.createGridItem}
                onPress={() => {
                  setCreateSheetOpen(false);
                  navigation.navigate('Files', { openUpload: true });
                }}
              >
                <View style={[styles.createCircle, { backgroundColor: gridCardBg }]}>
                  <Ionicons name="cloud-upload-outline" size={24} color={mutedText} />
                </View>
                <Text style={[styles.createItemLabel, { color: colors.foreground }]}>Upload</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.createGridItem}
                onPress={() => {
                  setCreateSheetOpen(false);
                  navigation.navigate('Files', { openPhotos: true });
                }}
              >
                <View style={[styles.createCircle, { backgroundColor: gridCardBg }]}>
                  <Ionicons name="images-outline" size={24} color={mutedText} />
                </View>
                <Text style={[styles.createItemLabel, { color: colors.foreground }]}>Media</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  tabsRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    position: 'relative',
  },
  tabLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  tabIndicator: {
    position: 'absolute',
    bottom: 0,
    width: 48,
    height: 3,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
  verifyStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  sortLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  viewToggleBtn: {
    padding: 4,
  },
  centerState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 72,
    paddingHorizontal: 28,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '500',
    marginTop: 14,
  },
  emptySub: {
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
  },
  driveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  rowLeadingIcon: {
    marginRight: 16,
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
  gridWrap: {
    paddingHorizontal: 14,
  },
  folderChipCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    marginBottom: 10,
  },
  gridRowContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  fileGridCard: {
    width: '48.4%',
    borderRadius: 12,
    padding: 10,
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
    height: 100,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  gridMeta: {
    fontSize: 11,
  },
  activityList: {
    paddingHorizontal: 14,
    gap: 10,
  },
  activityCard: {
    borderRadius: 14,
    padding: 14,
  },
  activityTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  activityCardTitle: {
    fontSize: 15,
    fontWeight: '500',
    flex: 1,
  },
  activityCardSub: {
    fontSize: 13,
    lineHeight: 18,
  },
  activityLink: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 8,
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
});
