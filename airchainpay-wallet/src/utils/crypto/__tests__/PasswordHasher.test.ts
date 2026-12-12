import { webcrypto } from 'node:crypto';
import CryptoJS from 'crypto-js';
import { PasswordHasher } from '../PasswordHasher';

jest.mock('react-native-get-random-values', () => ({}));
jest.mock('../../Logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

Object.defineProperty(globalThis, 'crypto', {
  configurable: true,
  value: webcrypto,
});

describe('PasswordHasher', () => {
  it('creates and verifies full-length PBKDF2-SHA256 hashes with fresh salts', () => {
    const first = PasswordHasher.hashPassword('Str0ng!Passw0rd');
    const second = PasswordHasher.hashPassword('Str0ng!Passw0rd');

    const [version, iterations, salt, hash] = first.split('
    expect(second).not.toBe(first);
    expect(PasswordHasher.verifyPassword('Str0ng!Passw0rd', first)).toBe(true);
    expect(PasswordHasher.verifyPassword('wrong-password', first)).toBe(false);
  });

  it('verifies existing v1 hashes and marks them for upgrade', () => {
    const password = 'Str0ng!Passw0rd';
    const salt = 'ab'.repeat(32);
    const hash = CryptoJS.PBKDF2(password, salt, {
      keySize: 2,
      iterations: 100000,
      hasher: CryptoJS.algo.SHA256,
    }).toString();
    const legacyHash = `v1$100000$${salt}$${hash}`;

    expect(PasswordHasher.verifyPassword(password, legacyHash)).toBe(true);
    expect(PasswordHasher.needsRehash(legacyHash)).toBe(true);
    expect(PasswordHasher.isSecureHash(legacyHash)).toBe(true);
  });

  it('fails closed when secure randomness is unavailable', () => {
    const originalCrypto = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: undefined });

    try {
      expect(() => PasswordHasher.hashPassword('Str0ng!Passw0rd')).toThrow(
        'Secure random number generation is unavailable',
      );
    } finally {
      Object.defineProperty(globalThis, 'crypto', {
        configurable: true,
        value: originalCrypto,
      });
    }
  });
});
);
    expect(version).toBe('v2');
    expect(iterations).toBe('100000');
    expect(salt).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).toMatch(/^[a-f0-9]{128}$/);
    expect(second).not.toBe(first);
    expect(PasswordHasher.verifyPassword('Str0ng!Passw0rd', first)).toBe(true);
    expect(PasswordHasher.verifyPassword('wrong-password', first)).toBe(false);
  });

  it('verifies existing v1 hashes and marks them for upgrade', () => {
    const password = 'Str0ng!Passw0rd';
    const salt = 'ab'.repeat(32);
    const hash = CryptoJS.PBKDF2(password, salt, {
      keySize: 2,
      iterations: 100000,
      hasher: CryptoJS.algo.SHA256,
    }).toString();
    const legacyHash = `v1$100000$${salt}$${hash}`;

    expect(PasswordHasher.verifyPassword(password, legacyHash)).toBe(true);
    expect(PasswordHasher.needsRehash(legacyHash)).toBe(true);
    expect(PasswordHasher.isSecureHash(legacyHash)).toBe(true);
  });

  it('fails closed when secure randomness is unavailable', () => {
    const originalCrypto = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: undefined });

    try {
      expect(() => PasswordHasher.hashPassword('Str0ng!Passw0rd')).toThrow(
        'Secure random number generation is unavailable',
      );
    } finally {
      Object.defineProperty(globalThis, 'crypto', {
        configurable: true,
        value: originalCrypto,
      });
    }
  });
});
