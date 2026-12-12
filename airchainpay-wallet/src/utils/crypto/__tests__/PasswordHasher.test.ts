jest.mock('react-native-get-random-values', () => ({}));
jest.mock('../../Logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

import { webcrypto } from 'node:crypto';
import { PasswordHasher } from '../PasswordHasher';

Object.defineProperty(globalThis, 'crypto', {
  configurable: true,
  value: webcrypto,
});

describe('PasswordHasher', () => {
  it('hashes and verifies passwords with a fresh secure salt', () => {
    const first = PasswordHasher.hashPassword('Str0ng!Passw0rd');
    const second = PasswordHasher.hashPassword('Str0ng!Passw0rd');

    expect(first).toMatch(/^v1\\$100000\\$[a-f0-9]{64}\\$[a-f0-9]{128}$/);
    expect(second).not.toBe(first);
    expect(PasswordHasher.verifyPassword('Str0ng!Passw0rd', first)).toBe(true);
    expect(PasswordHasher.verifyPassword('wrong-password', first)).toBe(false);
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
