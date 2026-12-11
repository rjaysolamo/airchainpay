import '../src/polyfills';

import { useEffect, useState, useCallback } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { FontAwesome } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';

import { useColorScheme } from '../hooks/useColorScheme';
import { ThemeContext } from '../hooks/useThemeContext';
import WalletSetupScreen from '../src/components/WalletSetupScreen';
import { useAuthState } from '../src/hooks/useAuthState';
import { secureStorage } from '../src/utils/SecureStorageService';

const safeStorage = {
  getItem: async (key: string) => {
    try {
      return await AsyncStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string) => {
    try {
      await AsyncStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  },
};

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const systemColorScheme = useColorScheme();
  const [userColorScheme, setUserColorScheme] = useState<'light' | 'dark' | null>(null);
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
    ...FontAwesome.font,
  });
  const { hasWallet, isAuthenticated, isLoading: authLoading, refreshAuthState } = useAuthState();

  useEffect(() => {
    const loadTheme = async () => {
      const savedTheme = await safeStorage.getItem('user-theme');
      if (savedTheme === 'light' || savedTheme === 'dark') {
        setUserColorScheme(savedTheme);
      }
    };
    void loadTheme();
  }, []);

  const colorScheme = userColorScheme || systemColorScheme || 'light';
  const toggleTheme = useCallback(async () => {
    const nextTheme = colorScheme === 'dark' ? 'light' : 'dark';
    setUserColorScheme(nextTheme);
    await safeStorage.setItem('user-theme', nextTheme);
  }, [colorScheme]);

  useEffect(() => {
    if (error) {
      console.warn('Font loading failed; using system fonts:', error);
    }
  }, [error]);

  useEffect(() => {
    if (loaded) {
      void SplashScreen.hideAsync();
    }
  }, [loaded]);

  useEffect(() => {
    if (!loaded) return;
    const migrate = async () => {
      try {
        const purgedCount = await secureStorage.migrateAndPurgeLegacyBackups();
        if (purgedCount > 0) {
          await refreshAuthState();
        }
      } catch (migrationError) {
        console.error('[App] Legacy secret migration failed:', migrationError);
      }
    };
    void migrate();
  }, [loaded, refreshAuthState]);

  if (!loaded || authLoading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#111' }}>
        <ActivityIndicator size="large" color="#fff" />
      </View>
    );
  }

  if (!hasWallet || !isAuthenticated) {
    return (
      <WalletSetupScreen
        onWalletCreated={refreshAuthState}
        title={!hasWallet ? 'Welcome to AirChainPay' : 'Welcome Back'}
        subtitle={!hasWallet ? 'Create a wallet to test Bluetooth ETH transfers' : 'Unlock your wallet to continue'}
      />
    );
  }

  return (
    <ThemeContext.Provider value={{ colorScheme: colorScheme as 'light' | 'dark', toggleTheme }}>
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack>
    </ThemeContext.Provider>
  );
}
