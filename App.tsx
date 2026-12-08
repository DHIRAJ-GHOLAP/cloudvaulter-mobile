import 'react-native-gesture-handler';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import React, { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Updates from 'expo-updates';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, AppState, Linking, View } from 'react-native';
import Toast from 'react-native-toast-message';

import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { Colors } from './src/constants/colors';

// Auth Screens
import LoginScreen from './src/screens/auth/LoginScreen';
import RegisterScreen from './src/screens/auth/RegisterScreen';
import ForgotPasswordScreen from './src/screens/auth/ForgotPasswordScreen';
import ResetPasswordScreen from './src/screens/auth/ResetPasswordScreen';

// Main Screens
import DashboardScreen from './src/screens/main/DashboardScreen';
import FilesScreen from './src/screens/main/FilesScreen';
import PhotosScreen from './src/screens/main/PhotosScreen';
import BillingScreen from './src/screens/main/BillingScreen';
import ProfileScreen from './src/screens/main/ProfileScreen';
import DeveloperScreen from './src/screens/main/DeveloperScreen';
import FilePreviewScreen from './src/screens/main/FilePreviewScreen';

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
  ResetPassword: { token?: string };
};

export type MainTabParamList = {
  Dashboard: undefined;
  Files: undefined;
  Photos: undefined;
  Billing: undefined;
  Profile: undefined;
};

export type RootStackParamList = {
  MainTabs: undefined;
  Developer: undefined;
  FilePreview: { file: any };
};

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();
const RootStack = createNativeStackNavigator<RootStackParamList>();

function MainTabs() {
  const { colors, isDark } = useTheme();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: isDark ? '#E3E3E3' : '#1F1F1F',
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarStyle: {
          backgroundColor: isDark ? '#1E1F20' : '#F3F6FC',
          borderTopColor: colors.border,
          borderTopWidth: 1,
          paddingBottom: 8,
          paddingTop: 6,
          height: 68,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          marginTop: 2,
        },
        tabBarIcon: ({ focused }) => {
          let iconName: keyof typeof Ionicons.glyphMap = 'home';
          if (route.name === 'Dashboard') {
            iconName = focused ? 'home' : 'home-outline';
          } else if (route.name === 'Files') {
            iconName = focused ? 'folder' : 'folder-outline';
          } else if (route.name === 'Photos') {
            iconName = focused ? 'images' : 'images-outline';
          } else if (route.name === 'Billing') {
            iconName = focused ? 'wallet' : 'wallet-outline';
          } else if (route.name === 'Profile') {
            iconName = focused ? 'person' : 'person-outline';
          }
          return (
            <View
              style={{
                backgroundColor: focused ? colors.accent : 'transparent',
                paddingHorizontal: 14,
                paddingVertical: 3,
                borderRadius: 16,
              }}
            >
              <Ionicons
                name={iconName}
                size={20}
                color={focused ? colors.accentForeground : colors.mutedForeground}
              />
            </View>
          );
        },
      })}
    >
      <Tab.Screen name="Dashboard" component={DashboardScreen} options={{ title: 'Home' }} />
      <Tab.Screen name="Files" component={FilesScreen} options={{ title: 'Files' }} />
      <Tab.Screen name="Photos" component={PhotosScreen} options={{ title: 'Photos' }} />
      <Tab.Screen name="Billing" component={BillingScreen} options={{ title: 'Billing' }} />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profile' }} />
    </Tab.Navigator>
  );
}

function AuthNavigator() {
  const { colors } = useTheme();
  return (
    <AuthStack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
        animation: 'slide_from_right',
      }}
    >
      <AuthStack.Screen name="Login" component={LoginScreen} />
      <AuthStack.Screen name="Register" component={RegisterScreen} />
      <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <AuthStack.Screen name="ResetPassword" component={ResetPasswordScreen} />
    </AuthStack.Navigator>
  );
}

function MainNavigator() {
  const { colors } = useTheme();
  return (
    <RootStack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
        animation: 'slide_from_right',
      }}
    >
      <RootStack.Screen name="MainTabs" component={MainTabs} />
      <RootStack.Screen
        name="Developer"
        component={DeveloperScreen}
        options={{
          headerShown: true,
          headerTitle: 'Developer Settings',
          headerStyle: { backgroundColor: colors.card },
          headerTintColor: colors.foreground,
          headerBackTitle: 'Back',
        }}
      />
      <RootStack.Screen
        name="FilePreview"
        component={FilePreviewScreen}
        options={{ headerShown: false }}
      />
    </RootStack.Navigator>
  );
}

const linking = {
  prefixes: ['cloudvaulter://', 'space.cloudvaulter.app://', 'https://app.cloudvaulter.space'],
  config: {
    screens: {
      ResetPassword: 'reset-password',
      ForgotPassword: 'forgot-password',
      Login: 'login',
      Register: 'register',
    },
  },
};

function AppContent() {
  const { isAuthenticated, isLoading, loginWithAccessToken } = useAuth();
  const { colors, isDark } = useTheme();

  useEffect(() => {
    const handleDeepLink = (url: string | null) => {
      if (!url) return;
      const accessMatch = url.match(/[?&]access_token=([^&#]+)/);
      if (accessMatch?.[1]) {
        loginWithAccessToken(decodeURIComponent(accessMatch[1])).catch(() => {});
      }
    };

    Linking.getInitialURL().then(handleDeepLink).catch(() => {});
    const sub = Linking.addEventListener('url', (event) => handleDeepLink(event.url));
    return () => sub.remove();
  }, [loginWithAccessToken]);

  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    let lastCheckedAt = 0;

    const checkOtaUpdate = async () => {
      const now = Date.now();
      if (now - lastCheckedAt < 5 * 60 * 1000) return;
      lastCheckedAt = now;
      try {
        const res = await Updates.checkForUpdateAsync();
        if (res.isAvailable) {
          const fetched = await Updates.fetchUpdateAsync();
          if (fetched.isNew) {
            Toast.show({
              type: 'info',
              text1: 'App Update Ready',
              text2: 'Restart CloudVaulter anytime (or tap Check Updates in Profile) to apply.',
              visibilityTime: 5000,
            });
          }
        }
      } catch {
        // Silent fallback so startup is never blocked when offline
      }
    };

    checkOtaUpdate();
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        checkOtaUpdate();
      }
    });
    return () => appStateSub.remove();
  }, []);

  if (isLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {isAuthenticated ? <MainNavigator /> : <AuthNavigator />}
    </>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AuthProvider>
            <NavigationContainer linking={linking}>
              <AppContent />
            </NavigationContainer>
            <Toast />
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
