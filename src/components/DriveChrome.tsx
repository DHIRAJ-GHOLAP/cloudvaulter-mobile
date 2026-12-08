import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Modal,
  Pressable,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { dashboardApi, walletApi } from '../lib/api';
import { formatBytes, formatCurrency } from '../lib/utils';

interface DriveSearchHeaderProps {
  navigation: any;
  activeRoute: 'Dashboard' | 'Files' | 'Photos' | 'Billing';
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  placeholder?: string;
}

export function DriveSearchHeader({
  navigation,
  activeRoute,
  searchQuery,
  onChangeSearch,
  placeholder = 'Search in Drive',
}: DriveSearchHeaderProps) {
  const { colors, isDark } = useTheme();
  const { user } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [storageBytes, setStorageBytes] = useState(0);
  const [walletBalance, setWalletBalance] = useState<number>(user?.walletBalance ?? 0);

  useEffect(() => {
    if (!drawerOpen) return;
    Promise.allSettled([dashboardApi.getStats(), walletApi.getBalance()]).then(([dash, wal]) => {
      if (dash.status === 'fulfilled' && dash.value) {
        setStorageBytes(dash.value.storage_used ?? dash.value.totalStorage ?? 0);
      }
      if (wal.status === 'fulfilled' && wal.value && typeof wal.value.balance === 'number') {
        setWalletBalance(wal.value.balance);
      }
    });
  }, [drawerOpen]);

  const initial = (user?.name || user?.email || 'U').charAt(0).toUpperCase();
  const quotaCapBytes = Math.max(storageBytes, 15 * 1024 * 1024 * 1024);
  const quotaPct = Math.min(100, Math.max(storageBytes > 0 ? 4 : 0, Math.round((storageBytes / quotaCapBytes) * 100)));

  const drawerBg = isDark ? '#1B1B1D' : '#F8FAFD';
  const pillBg = isDark ? '#282A2C' : '#E9EEF6';
  const activeBg = isDark ? '#004A77' : '#C2E7FF';
  const activeFg = isDark ? '#C2E7FF' : '#001D35';
  const mutedFg = isDark ? '#C4C7C5' : '#444746';

  const navItems: {
    key: string;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    activeIcon: keyof typeof Ionicons.glyphMap;
    route: string;
  }[] = [
    { key: 'Dashboard', label: 'Home', icon: 'home-outline', activeIcon: 'home', route: 'Dashboard' },
    { key: 'Files', label: 'My Drive', icon: 'folder-outline', activeIcon: 'folder', route: 'Files' },
    { key: 'Photos', label: 'Photos & Media', icon: 'images-outline', activeIcon: 'images', route: 'Photos' },
    { key: 'Billing', label: 'Storage & Wallet', icon: 'cloud-outline', activeIcon: 'cloud', route: 'Billing' },
  ];

  const handleNavigate = (routeName: string) => {
    setDrawerOpen(false);
    navigation.navigate(routeName);
  };

  return (
    <>
      <View style={[styles.searchBar, { backgroundColor: pillBg }]}>
        <TouchableOpacity
          style={styles.menuBtn}
          onPress={() => setDrawerOpen(true)}
          accessibilityLabel="Open navigation drawer"
        >
          <Ionicons name="menu" size={23} color={mutedFg} />
        </TouchableOpacity>

        <TextInput
          style={[styles.searchInput, { color: colors.foreground }]}
          placeholder={placeholder}
          placeholderTextColor={mutedFg}
          value={searchQuery}
          onChangeText={onChangeSearch}
          returnKeyType="search"
        />

        {searchQuery ? (
          <TouchableOpacity onPress={() => onChangeSearch('')} style={styles.clearBtn}>
            <Ionicons name="close" size={20} color={mutedFg} />
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={[styles.avatar, { backgroundColor: isDark ? '#004A77' : '#0B57D0' }]}
          onPress={() => navigation.navigate('Profile')}
          accessibilityLabel="Open account settings"
        >
          <Text style={[styles.avatarText, { color: isDark ? '#C2E7FF' : '#FFFFFF' }]}>{initial}</Text>
        </TouchableOpacity>
      </View>

      <Modal
        visible={drawerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDrawerOpen(false)}
      >
        <View style={styles.drawerOverlay}>
          <View style={[styles.drawerPanel, { backgroundColor: drawerBg }]}>
            <View style={[styles.drawerBrandRow, { borderBottomColor: isDark ? '#2A2B2E' : '#E1E3E1' }]}>
              <View style={styles.driveGlyph}>
                <View style={[styles.glyphSeg, { backgroundColor: '#1A73E8' }]} />
                <View style={[styles.glyphSeg, { backgroundColor: '#FBBC04' }]} />
                <View style={[styles.glyphSeg, { backgroundColor: '#34A853' }]} />
              </View>
              <Text style={[styles.drawerBrandTitle, { color: colors.foreground }]}>Drive</Text>
              <Text style={[styles.drawerBrandSub, { color: mutedFg }]}>CloudVaulter</Text>
            </View>

            <ScrollView style={styles.drawerScroll} showsVerticalScrollIndicator={false}>
              <View style={{ paddingTop: 10 }}>
                {navItems.map((item) => {
                  const isActive = activeRoute === item.key;
                  return (
                    <TouchableOpacity
                      key={item.key}
                      style={[
                        styles.drawerItem,
                        isActive && { backgroundColor: activeBg },
                      ]}
                      onPress={() => handleNavigate(item.route)}
                      activeOpacity={0.75}
                    >
                      <Ionicons
                        name={isActive ? item.activeIcon : item.icon}
                        size={21}
                        color={isActive ? activeFg : mutedFg}
                        style={{ marginRight: 16 }}
                      />
                      <Text
                        style={[
                          styles.drawerItemLabel,
                          { color: isActive ? activeFg : colors.foreground, fontWeight: isActive ? '600' : '500' },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={[styles.drawerDivider, { backgroundColor: isDark ? '#2A2B2E' : '#E1E3E1' }]} />

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() => handleNavigate('Developer')}
                activeOpacity={0.75}
              >
                <Ionicons name="code-slash-outline" size={21} color={mutedFg} style={{ marginRight: 16 }} />
                <Text style={[styles.drawerItemLabel, { color: colors.foreground }]}>Developer API</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() => handleNavigate('Profile')}
                activeOpacity={0.75}
              >
                <Ionicons name="settings-outline" size={21} color={mutedFg} style={{ marginRight: 16 }} />
                <Text style={[styles.drawerItemLabel, { color: colors.foreground }]}>Settings & Updates</Text>
              </TouchableOpacity>

              <View style={[styles.drawerDivider, { backgroundColor: isDark ? '#2A2B2E' : '#E1E3E1' }]} />

              {/* Google Drive style Storage block */}
              <TouchableOpacity
                style={styles.storageBlock}
                onPress={() => handleNavigate('Billing')}
                activeOpacity={0.8}
              >
                <View style={styles.storageTitleRow}>
                  <Ionicons name="cloud-outline" size={20} color={mutedFg} style={{ marginRight: 14 }} />
                  <Text style={[styles.storageTitle, { color: colors.foreground }]}>Storage</Text>
                </View>
                <View style={[styles.progressTrack, { backgroundColor: isDark ? '#3C4043' : '#E1E3E1' }]}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${quotaPct}%`, backgroundColor: isDark ? '#A8C7FA' : '#0B57D0' },
                    ]}
                  />
                </View>
                <Text style={[styles.storageSub, { color: mutedFg }]}>
                  {formatBytes(storageBytes)} used · Wallet {formatCurrency(walletBalance)}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
          <Pressable style={styles.drawerBackdrop} onPress={() => setDrawerOpen(false)} />
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    marginTop: 8,
    marginBottom: 4,
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 10,
  },
  menuBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    paddingHorizontal: 8,
    height: '100%',
  },
  clearBtn: {
    padding: 6,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2,
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '600',
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  drawerPanel: {
    width: 296,
    maxWidth: '82%',
    height: '100%',
    paddingTop: 48,
  },
  drawerBackdrop: {
    flex: 1,
  },
  drawerBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  driveGlyph: {
    flexDirection: 'row',
    gap: 2.5,
    marginRight: 10,
    alignItems: 'center',
  },
  glyphSeg: {
    width: 5,
    height: 16,
    borderRadius: 3,
    transform: [{ skewX: '-16deg' }],
  },
  drawerBrandTitle: {
    fontSize: 22,
    fontWeight: '500',
  },
  drawerBrandSub: {
    fontSize: 12,
    marginLeft: 8,
    marginTop: 4,
  },
  drawerScroll: {
    flex: 1,
  },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    paddingHorizontal: 20,
    marginRight: 14,
    borderTopRightRadius: 24,
    borderBottomRightRadius: 24,
  },
  drawerItemLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  drawerDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 8,
    marginHorizontal: 16,
  },
  storageBlock: {
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  storageTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  storageTitle: {
    fontSize: 14,
    fontWeight: '500',
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  storageSub: {
    fontSize: 12,
  },
});
