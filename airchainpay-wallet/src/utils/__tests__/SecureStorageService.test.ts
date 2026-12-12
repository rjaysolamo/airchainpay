const mockTestService = 'com.airchainpay.wallet.keychain-test';

jest.mock('react-native-keychain', () => {
  let probeCredential: { username: string; password: string } | null = null;

  return {
    ACCESSIBLE: { WHEN_UNLOCKED: 'WHEN_UNLOCKED' },
    SECURITY_LEVEL: { SECURE_HARDWARE: 'SECURE_HARDWARE' },
    getSupportedBiometryType: jest.fn().mockResolvedValue(null),
    setGenericPassword: jest.fn(
      async (username: string, password: string, options?: { service?: string }) => {
        if (options?.service === mockTestService) {
          probeCredential = { username, password };
        }
        return true;
      },
    ),
    getGenericPassword: jest.fn(async (options?: { service?: string }) => {
      if (options?.service === mockTestService) {
        return probeCredential;
      }

      return {
        username: 'wallet_data',
        password: JSON.stringify({ wallet_private_key: 'existing-wallet-secret' }),
      };
    }),
    resetGenericPassword: jest.fn(async (options?: { service?: string }) => {
      if (options?.service === mockTestService) {
        probeCredential = null;
      }
      return true;
    }),
  };
});

jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn().mockResolvedValue(undefined),
  getItemAsync: jest.fn().mockResolvedValue(null),
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn().mockResolvedValue(null),
    removeItem: jest.fn().mockResolvedValue(undefined),
    getAllKeys: jest.fn().mockResolvedValue([]),
  },
}));

jest.mock('../Logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

function loadSecureStorage() {
  jest.resetModules();

  const keychain = require('react-native-keychain');
  const secureStore = require('expo-secure-store');
  const asyncStorage = require('@react-native-async-storage/async-storage').default;
  const { SecureStorageService } = require('../SecureStorageService');

  return {
    service: SecureStorageService.getInstance(),
    keychain,
    secureStore,
    asyncStorage,
  };
}

describe('SecureStorageService', () => {
  it('probes Keychain in an isolated service without touching wallet credentials', async () => {
    const { service, keychain } = loadSecureStorage();

    expect(await service.isKeychainAvailable()).toBe(true);
    expect(keychain.setGenericPassword).toHaveBeenCalledWith(
      '__test_keychain_access__',
      expect.any(String),
      expect.objectContaining({ service: mockTestService }),
    );
    expect(keychain.getGenericPassword).toHaveBeenCalledWith({ service: mockTestService });
    expect(keychain.resetGenericPassword).toHaveBeenCalledWith({ service: mockTestService });
    expect(keychain.getGenericPassword).not.toHaveBeenCalledWith();
    expect(keychain.resetGenericPassword).not.toHaveBeenCalledWith();
  });

  it('cleans up the isolated probe credential when the probe fails', async () => {
    const { service, keychain } = loadSecureStorage();
    keychain.setGenericPassword.mockRejectedValueOnce(new Error('Keychain unavailable'));

    expect(await service.isKeychainAvailable()).toBe(false);
    expect(keychain.resetGenericPassword).toHaveBeenCalledWith({ service: mockTestService });
  });

  it('clears the Keychain record, SecureStore entries, and legacy plaintext backups', async () => {
    const { service, keychain, secureStore, asyncStorage } = loadSecureStorage();

    await service.clearAll();

    expect(keychain.resetGenericPassword).toHaveBeenCalledWith();
    expect(secureStore.deleteItemAsync).toHaveBeenCalledTimes(5);
    expect(asyncStorage.removeItem).toHaveBeenCalledWith('backup_wallet_private_key');
    expect(asyncStorage.removeItem).toHaveBeenCalledWith('backup_wallet_seed_phrase');
    expect(asyncStorage.removeItem).toHaveBeenCalledWith('backup_temp_seed_phrase');
    expect(asyncStorage.removeItem).toHaveBeenCalledWith('backup_wallet_password');
    expect(asyncStorage.removeItem).toHaveBeenCalledWith('backup_backup_confirmed');
  });

  it('reports failure when the Keychain credential cannot be cleared', async () => {
    const { service, keychain } = loadSecureStorage();
    await service.isKeychainAvailable();
    keychain.resetGenericPassword.mockRejectedValueOnce(new Error('delete failed'));

    await expect(service.clearAll()).rejects.toThrow(
      'Failed to clear all secure storage data',
    );
  });
});
