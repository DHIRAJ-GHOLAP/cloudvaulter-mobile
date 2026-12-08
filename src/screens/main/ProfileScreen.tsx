import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import * as Updates from 'expo-updates';
import Toast from 'react-native-toast-message';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useNavigation } from '@react-navigation/native';
import { userApi, authApi } from '../../lib/api';
import { Colors } from '../../constants/colors';

export default function ProfileScreen() {
  const { colors, isDark, theme, setTheme } = useTheme();
  const { user, logout, updateUser } = useAuth();
  const navigation = useNavigation<any>();

  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editName, setEditName] = useState(user?.name || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const openEditProfile = () => {
    setEditName(user?.name || '');
    setEditModalVisible(true);
  };

  const handleSaveProfile = async () => {
    const trimmed = editName.trim();
    if (!trimmed) {
      Alert.alert('Invalid Name', 'Please enter your display name.');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await userApi.updateProfile({ name: trimmed });
      updateUser({ name: updated?.name || trimmed });
      setEditModalVisible(false);
      Toast.show({ type: 'success', text1: 'Profile updated', text2: trimmed });
    } catch (err: any) {
      Alert.alert('Update Failed', err?.response?.data?.detail || err?.message || 'Could not save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const getInitials = (name?: string) => {
    if (!name) return 'U';
    return name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Logout', style: 'destructive', onPress: logout }
    ]);
  };

  const handleToggleTheme = () => {
    Alert.alert('Select Theme', 'Choose your preferred appearance', [
      { text: 'Light', onPress: () => setTheme('light') },
      { text: 'Dark', onPress: () => setTheme('dark') },
      { text: 'System Default', onPress: () => setTheme('system') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleCheckUpdates = async () => {
    if (checkingUpdate) return;
    if (__DEV__ || !Updates.isEnabled) {
      Alert.alert(
        'Over-the-Air Updates',
        `OTA updates run in release builds.\nRuntime: v${Updates.runtimeVersion || '1.0.0'}`
      );
      return;
    }
    setCheckingUpdate(true);
    try {
      const check = await Updates.checkForUpdateAsync();
      if (!check.isAvailable) {
        const shortId = Updates.updateId ? Updates.updateId.slice(0, 8) : 'built-in';
        Alert.alert(
          'Up to Date',
          `You are on the latest CloudVaulter UI.\nRuntime: v${Updates.runtimeVersion || '1.0.0'}\nBundle: ${Updates.isEmbeddedLaunch ? 'Built-in' : `OTA (${shortId})`}`
        );
        return;
      }
      await Updates.fetchUpdateAsync();
      Alert.alert(
        'Update Downloaded',
        'A new CloudVaulter update is ready. Restart the app now to apply it immediately?',
        [
          { text: 'On Next Restart', style: 'cancel' },
          { text: 'Restart Now', onPress: () => Updates.reloadAsync().catch(() => {}) },
        ]
      );
    } catch (err: any) {
      Alert.alert('Update Check Failed', err?.message || 'Could not reach the update server.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const renderSectionHeader = (title: string) => (
    <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>{title}</Text>
  );

  const renderRow = (icon: string, title: string, onPress?: () => void, rightText?: string, danger = false) => (
    <TouchableOpacity
      style={[styles.row, { backgroundColor: colors.card, borderBottomColor: colors.border }]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={styles.rowLeft}>
        <Ionicons name={icon as any} size={22} color={danger ? '#DC2626' : Colors.primary} style={styles.rowIcon} />
        <Text style={[styles.rowTitle, { color: danger ? '#DC2626' : colors.foreground }]}>{title}</Text>
      </View>
      <View style={styles.rowRight}>
        {rightText && <Text style={[styles.rightText, { color: colors.mutedForeground }]}>{rightText}</Text>}
        <Ionicons name="chevron-forward" size={18} color={colors.mutedForeground} />
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['left', 'right', 'bottom']}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={[styles.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{getInitials(user?.name)}</Text>
          </View>
          <Text style={[styles.name, { color: colors.foreground }]}>{user?.name || 'User'}</Text>
          <Text style={[styles.email, { color: colors.mutedForeground }]}>{user?.email || 'user@example.com'}</Text>
          
          <View style={styles.badgeContainer}>
            <View style={[styles.badge, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Text style={[styles.badgeText, { color: colors.foreground }]}>{user?.role?.toUpperCase() || 'USER'}</Text>
            </View>
            <View style={[styles.badge, { backgroundColor: 'rgba(22, 163, 74, 0.12)', borderColor: 'rgba(22, 163, 74, 0.3)' }]}>
              <Text style={[styles.badgeText, { color: '#16A34A' }]}>Pay-As-You-Go</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          {renderSectionHeader('ACCOUNT')}
          {renderRow('person-outline', 'Edit Profile', openEditProfile)}
          {renderRow('lock-closed-outline', 'Change Password', () => {
            Alert.alert('Reset Password', `Send a password reset link & token to ${user?.email}?`, [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Send Link',
                onPress: async () => {
                  try {
                    if (user?.email) {
                      await authApi.forgotPassword(user.email);
                      Toast.show({ type: 'success', text1: 'Reset Email Sent', text2: 'Check your inbox for the reset link & token.' });
                    }
                  } catch {
                    Alert.alert('Error', 'Could not send reset email right now.');
                  }
                },
              },
            ]);
          })}
          {renderRow('mail-outline', 'Email Preferences', () => Alert.alert('Email Preferences', 'Security and billing email alerts are active for your account.'))}
        </View>

        <View style={styles.section}>
          {renderSectionHeader('CLOUDVAULTER SUITE')}
          {renderRow('film-outline', 'CloudVault Gallery (Netflix UI)', () => WebBrowser.openBrowserAsync('https://gallery.cloudvaulter.space'))}
          {renderRow('play-circle-outline', 'About & 30s Keynote Video', () => WebBrowser.openBrowserAsync('https://app.cloudvaulter.space/about'))}
          {renderRow('pricetag-outline', 'Transparent Pricing', () => WebBrowser.openBrowserAsync('https://app.cloudvaulter.space/pricing'))}
          {renderRow('flask-outline', 'Beta Program Features', () => WebBrowser.openBrowserAsync('https://app.cloudvaulter.space/beta-features'))}
        </View>

        <View style={styles.section}>
          {renderSectionHeader('APP SETTINGS')}
          {renderRow('color-palette-outline', 'Theme', handleToggleTheme, theme === 'system' ? 'System' : isDark ? 'Dark' : 'Light')}
          {renderRow(
            'cloud-download-outline',
            'App Updates (OTA)',
            handleCheckUpdates,
            checkingUpdate ? 'Checking...' : Updates.isEmbeddedLaunch ? 'Built-in' : `OTA ${Updates.updateId?.slice(0, 6) || ''}`
          )}
          {renderRow('notifications-outline', 'Notifications', () => Alert.alert('Notifications', 'Vault and billing notifications are active.'))}
        </View>

        <View style={styles.section}>
          {renderSectionHeader('DEVELOPER')}
          {renderRow('key-outline', 'API Keys & Stats', () => navigation.navigate('Developer'))}
          {renderRow('document-text-outline', 'API Documentation', () => WebBrowser.openBrowserAsync('https://api.cloudvaulter.space/docs'))}
        </View>

        <View style={styles.section}>
          {renderSectionHeader('SUPPORT')}
          {renderRow('help-circle-outline', 'Help & FAQ', () => WebBrowser.openBrowserAsync('https://app.cloudvaulter.space'))}
          {renderRow('chatbubble-outline', 'Contact Support', () => Linking.openURL('mailto:support@cloudvaulter.space?subject=CloudVaulter%20Support'))}
          {renderRow('shield-checkmark-outline', 'Privacy Policy', () => WebBrowser.openBrowserAsync('https://app.cloudvaulter.space/privacy'))}
          {renderRow('document-outline', 'Terms of Service', () => WebBrowser.openBrowserAsync('https://app.cloudvaulter.space/terms'))}
        </View>

        <View style={styles.section}>
          {renderSectionHeader('DANGER ZONE')}
          {renderRow('trash-outline', 'Delete Account', () => Linking.openURL('mailto:support@cloudvaulter.space?subject=Account%20Deletion%20Request'), undefined, true)}
        </View>

        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
          <Text style={styles.logoutText}>Log Out</Text>
        </TouchableOpacity>

        <Text style={[styles.sloganFooter, { color: colors.mutedForeground }]}>
          Shape it your way — feels like yours, no burden, no stress. Keep your files secure.
        </Text>
        <Text style={[styles.version, { color: colors.mutedForeground }]}>CloudVaulter Mobile v1.0.5</Text>
      </ScrollView>

      <Modal visible={editModalVisible} transparent animationType="fade" onRequestClose={() => setEditModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Edit Profile</Text>
            <Text style={[styles.modalLabel, { color: colors.mutedForeground }]}>Display Name</Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]}
              value={editName}
              onChangeText={setEditName}
              placeholder="Your name"
              placeholderTextColor={colors.mutedForeground}
              autoFocus
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalCancelBtn, { borderColor: colors.border }]}
                onPress={() => setEditModalVisible(false)}
                disabled={savingProfile}
              >
                <Text style={[styles.modalCancelText, { color: colors.foreground }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSaveBtn, { backgroundColor: Colors.primary }]}
                onPress={handleSaveProfile}
                disabled={savingProfile}
              >
                {savingProfile ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSaveText}>Save</Text>
                )}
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
  header: { alignItems: 'center', paddingVertical: 28, borderBottomWidth: 1 },
  avatar: { width: 76, height: 76, borderRadius: 38, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  avatarText: { color: '#FFF', fontSize: 28, fontWeight: 'bold' },
  name: { fontSize: 22, fontWeight: '700', marginBottom: 4 },
  email: { fontSize: 14, marginBottom: 12 },
  badgeContainer: { flexDirection: 'row', gap: 8 },
  badge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, borderWidth: 1 },
  badgeText: { fontSize: 12, fontWeight: '600' },
  section: { marginTop: 20 },
  sectionHeader: { fontSize: 12, fontWeight: '700', marginLeft: 16, marginBottom: 8, letterSpacing: 0.8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  rowLeft: { flexDirection: 'row', alignItems: 'center' },
  rowIcon: { marginRight: 14 },
  rowTitle: { fontSize: 15, fontWeight: '500' },
  rowRight: { flexDirection: 'row', alignItems: 'center' },
  rightText: { marginRight: 8, fontSize: 13 },
  logoutButton: { margin: 24, marginBottom: 16, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: '#DC2626', alignItems: 'center', backgroundColor: 'rgba(220, 38, 38, 0.08)' },
  logoutText: { color: '#DC2626', fontSize: 15, fontWeight: '700' },
  sloganFooter: { textAlign: 'center', paddingHorizontal: 28, fontSize: 12, lineHeight: 17, marginBottom: 6 },
  version: { textAlign: 'center', marginBottom: 32, fontSize: 12 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', paddingHorizontal: 24 },
  modalCard: { borderRadius: 14, borderWidth: 1, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 14 },
  modalLabel: { fontSize: 12, fontWeight: '600', marginBottom: 6 },
  modalInput: { height: 46, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontSize: 15, marginBottom: 18 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  modalCancelBtn: { paddingHorizontal: 16, height: 40, borderRadius: 10, borderWidth: 1, justifyContent: 'center' },
  modalCancelText: { fontSize: 14, fontWeight: '600' },
  modalSaveBtn: { paddingHorizontal: 20, height: 40, borderRadius: 10, justifyContent: 'center', alignItems: 'center', minWidth: 80 },
  modalSaveText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
