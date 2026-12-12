import 'react-native-get-random-values';
import CryptoJS from 'crypto-js';
import { logger } from '../Logger';

/**
 * Password Hasher Utility
 * 
 * Implements secure password hashing with salt using crypto-js.
 * Provides bcrypt-like functionality for React Native with:
 * - Unique salt generation for each password
 * - Configurable iteration count for security
 * - Secure comparison without timing attacks
 * - Migration support for existing plain text passwords
 */
export class PasswordHasher {
  // Security configuration
  private static readonly SALT_LENGTH = 32;
  private static readonly HASH_LENGTH = 64;
  private static readonly ITERATIONS = 100000;
  private static readonly HASH_PREFIX = 'v2' + '$';
  private static readonly LEGACY_HASH_PREFIX = 'v1' + '$';
  private static readonly HASH_KEY_SIZE_WORDS = 16;

  /**
   * Generate a cryptographically secure random salt
   */
  private static generateSalt(): string {
    return Array.from(this.getRandomBytes(this.SALT_LENGTH), byte =>
      byte.toString(16).padStart(2, '0')
    ).join('');
  }

  /**
   * Hash a password with salt using PBKDF2
   * @param password - Plain text password
   * @param salt - Salt (optional, will generate if not provided)
   * @returns Hashed password with salt and metadata
   */
  static hashPassword(password: string, salt?: string): string {
    try {
      // Generate salt if not provided
      const generatedSalt = salt || this.generateSalt();
      
      // Use PBKDF2 for secure password hashing
      const hash = CryptoJS.PBKDF2(password, generatedSalt, {
        keySize: this.HASH_KEY_SIZE_WORDS, // CryptoJS keySize is measured in 32-bit words
        iterations: this.ITERATIONS,
        hasher: CryptoJS.algo.SHA256
      });

      // Create hash string with metadata
      const hashString = `${this.HASH_PREFIX}${this.ITERATIONS}$${generatedSalt}$${hash.toString()}`;
      
      logger.info('[PasswordHasher] Password hashed successfully');
      return hashString;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.error('[PasswordHasher] Failed to hash password:', reason);
      throw new Error(`Failed to hash password: ${reason}`);
    }
  }

  /**
   * Verify a password against a stored hash
   * @param password - Plain text password to verify
   * @param storedHash - Stored hash string
   * @returns True if password matches, false otherwise
   */
  static verifyPassword(password: string, storedHash: string): boolean {
    try {
      // Check if this is a legacy plain text password
      if (!this.isSecureHash(storedHash)) {
        logger.warn('[PasswordHasher] Legacy plain text password detected');
        return false; // Don't allow plain text passwords
      }

      // Parse the stored hash
      const parts = storedHash.split('$');
      if (parts.length !== 4) {
        logger.error('[PasswordHasher] Invalid hash format');
        return false;
      }

      const version = parts[0];
      const iterations = Number(parts[1]);
      const salt = parts[2];
      const storedHashValue = parts[3];
      const isLegacyHash = version === this.LEGACY_HASH_PREFIX.slice(0, -1);

      if (
        (version !== this.HASH_PREFIX.slice(0, -1) && !isLegacyHash) ||
        !Number.isSafeInteger(iterations) ||
        iterations < 1 ||
        iterations > 1_000_000 ||
        !/^[a-f0-9]{64}$/i.test(salt) ||
        !/^[a-f0-9]+$/i.test(storedHashValue) ||
        storedHashValue.length !== (isLegacyHash ? 16 : this.HASH_LENGTH * 2)
      ) {
        logger.error('[PasswordHasher] Invalid or unsupported hash metadata');
        return false;
      }

      // v1 stored 8 bytes due to a historical CryptoJS word-size error.
      // Verify it with its original output length; new hashes use 64 bytes.
      const hash = CryptoJS.PBKDF2(password, salt, {
        keySize: isLegacyHash ? 2 : this.HASH_KEY_SIZE_WORDS,
        iterations,
        hasher: CryptoJS.algo.SHA256
      });

      const hashValue = hash.toString();

      // Use constant-time comparison to prevent timing attacks
      const isValid = this.constantTimeCompare(hashValue, storedHashValue);
      
      logger.info('[PasswordHasher] Password verification completed', { isValid });
      return isValid;
    } catch (error) {
      logger.error('[PasswordHasher] Failed to verify password:', error);
      return false;
    }
  }

  /**
   * Constant-time string comparison to prevent timing attacks
   * @param a - First string
   * @param b - Second string
   * @returns True if strings are equal, false otherwise
   */
  private static constantTimeCompare(a: string, b: string): boolean {
    if (a.length !== b.length) {
      return false;
    }

    let result = 0;
    for (let i = 0; i < a.length; i++) {
      result |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }

    return result === 0;
  }

  /**
   * Check if a stored hash is in the new secure format
   * @param storedHash - Hash to check
   * @returns True if hash is in secure format, false if plain text
   */
  static isSecureHash(storedHash: string): boolean {
    return storedHash.startsWith(this.HASH_PREFIX) || storedHash.startsWith(this.LEGACY_HASH_PREFIX);
  }

  static needsRehash(storedHash: string): boolean {
    return storedHash.startsWith(this.LEGACY_HASH_PREFIX);
  }

  /**
   * Migrate a plain text password to secure hash format
   * @param plainTextPassword - Current plain text password
   * @returns New secure hash
   */
  static migratePlainTextPassword(plainTextPassword: string): string {
    logger.info('[PasswordHasher] Migrating plain text password to secure hash');
    return this.hashPassword(plainTextPassword);
  }

  /**
   * Return bytes from the platform CSPRNG. React Native installs
   * `crypto.getRandomValues` through the entrypoint polyfill.
   */
  private static getRandomBytes(length: number): Uint8Array {
    const cryptoObj =
      typeof globalThis !== 'undefined'
        ? (globalThis as unknown as {
            crypto?: { getRandomValues?: (array: Uint8Array) => Uint8Array };
          }).crypto
        : undefined;
    if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
      throw new Error('Secure random number generation is unavailable');
    }
    const bytes = new Uint8Array(length);
    try {
      cryptoObj.getRandomValues(bytes);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Secure random number generation failed: ${reason}`);
    }
    return bytes;
  }

  /**
   * Uniform random integer in [0, maxExclusive) using rejection sampling to
   * avoid the modulo bias present in `Math.floor(Math.random() * n)`.
   */
  private static secureRandomInt(maxExclusive: number): number {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
      throw new Error('secureRandomInt: maxExclusive must be a positive integer');
    }
    if (maxExclusive <= 256) {
      const limit = 256 - (256 % maxExclusive);
      while (true) {
        const b = this.getRandomBytes(1)[0];
        if (b < limit) {
          return b % maxExclusive;
        }
      }
    }
    const limit = 65536 - (65536 % maxExclusive);
    while (true) {
      const b = this.getRandomBytes(2);
      const v = (b[0] << 8) | b[1];
      if (v < limit) {
        return v % maxExclusive;
      }
    }
  }

  /**
   * Generate a secure random password
   * @param length - Password length (default: 16)
   * @returns Secure random password
   */
  static generateSecurePassword(length: number = 16): string {
    const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
    let password = '';
    
    // Ensure at least one character from each required category
    password += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[this.secureRandomInt(26)]; // Uppercase
    password += 'abcdefghijklmnopqrstuvwxyz'[this.secureRandomInt(26)]; // Lowercase
    password += '0123456789'[this.secureRandomInt(10)]; // Number
    password += '!@#$%^&*'[this.secureRandomInt(8)]; // Special character
    
    // Fill the rest with random characters
    for (let i = 4; i < length; i++) {
      password += charset[this.secureRandomInt(charset.length)];
    }
    
    // Unbiased Fisher-Yates shuffle driven by the CSPRNG (replaces the biased
    // `sort(() => Math.random() - 0.5)` comparator shuffle).
    const chars = password.split('');
    for (let i = chars.length - 1; i > 0; i--) {
      const j = this.secureRandomInt(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
  }

  /**
   * Validate password strength
   * @param password - Password to validate
   * @returns Validation result with details
   */
  static validatePasswordStrength(password: string): {
    isValid: boolean;
    score: number;
    feedback: string[];
  } {
    const feedback: string[] = [];
    let score = 0;

    // Length check
    if (password.length < 8) {
      feedback.push('Password must be at least 8 characters long');
    } else {
      score += Math.min(password.length - 8, 4); // Up to 4 points for length
    }

    // Character variety checks
    if (/[A-Z]/.test(password)) {
      score += 1;
    } else {
      feedback.push('Include at least one uppercase letter');
    }

    if (/[a-z]/.test(password)) {
      score += 1;
    } else {
      feedback.push('Include at least one lowercase letter');
    }

    if (/[0-9]/.test(password)) {
      score += 1;
    } else {
      feedback.push('Include at least one number');
    }

    if (/[^A-Za-z0-9]/.test(password)) {
      score += 1;
    } else {
      feedback.push('Include at least one special character');
    }

    // Common password check (basic)
    const commonPasswords = ['password', '123456', 'qwerty', 'admin', 'letmein'];
    if (commonPasswords.includes(password.toLowerCase())) {
      score -= 2;
      feedback.push('Avoid common passwords');
    }

    const isValid = score >= 3 && password.length >= 8;

    return {
      isValid,
      score: Math.max(0, score),
      feedback
    };
  }

  /**
   * Get hash metadata for debugging/migration
   * @param storedHash - Hash to analyze
   * @returns Hash metadata
   */
  static getHashMetadata(storedHash: string): {
    version: string;
    iterations: number;
    saltLength: number;
    hashLength: number;
    isSecure: boolean;
  } {
    if (!this.isSecureHash(storedHash)) {
      return {
        version: 'legacy',
        iterations: 0,
        saltLength: 0,
        hashLength: 0,
        isSecure: false
      };
    }

    const parts = storedHash.split('$');
    return {
      version: parts[0],
      iterations: parseInt(parts[1], 10),
      saltLength: parts[2].length,
      hashLength: parts[3].length,
      isSecure: true
    };
  }
} ;
  private static readonly LEGACY_HASH_PREFIX = 'v1

  /**
   * Generate a cryptographically secure random salt
   */
  private static generateSalt(): string {
    return Array.from(this.getRandomBytes(this.SALT_LENGTH), byte =>
      byte.toString(16).padStart(2, '0')
    ).join('');
  }

  /**
   * Hash a password with salt using PBKDF2
   * @param password - Plain text password
   * @param salt - Salt (optional, will generate if not provided)
   * @returns Hashed password with salt and metadata
   */
  static hashPassword(password: string, salt?: string): string {
    try {
      // Generate salt if not provided
      const generatedSalt = salt || this.generateSalt();
      
      // Use PBKDF2 for secure password hashing
      const hash = CryptoJS.PBKDF2(password, generatedSalt, {
        keySize: this.HASH_LENGTH / 32, // 64 bytes = 512 bits
        iterations: this.ITERATIONS,
        hasher: CryptoJS.algo.SHA256
      });

      // Create hash string with metadata
      const hashString = `${this.HASH_PREFIX}${this.ITERATIONS}$${generatedSalt}$${hash.toString()}`;
      
      logger.info('[PasswordHasher] Password hashed successfully');
      return hashString;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.error('[PasswordHasher] Failed to hash password:', reason);
      throw new Error(`Failed to hash password: ${reason}`);
    }
  }

  /**
   * Verify a password against a stored hash
   * @param password - Plain text password to verify
   * @param storedHash - Stored hash string
   * @returns True if password matches, false otherwise
   */
  static verifyPassword(password: string, storedHash: string): boolean {
    try {
      // Check if this is a legacy plain text password
      if (!storedHash.startsWith(this.HASH_PREFIX)) {
        logger.warn('[PasswordHasher] Legacy plain text password detected');
        return false; // Don't allow plain text passwords
      }

      // Parse the stored hash
      const parts = storedHash.split('$');
      if (parts.length !== 4) {
        logger.error('[PasswordHasher] Invalid hash format');
        return false;
      }

      const version = parts[0];
      const iterations = parseInt(parts[1], 10);
      const salt = parts[2];
      const storedHashValue = parts[3];

      // Verify version
      if (version !== this.HASH_PREFIX.slice(0, -1)) {
        logger.error('[PasswordHasher] Unsupported hash version');
        return false;
      }

      // Hash the provided password with the same salt and iterations
      const hash = CryptoJS.PBKDF2(password, salt, {
        keySize: this.HASH_LENGTH / 32,
        iterations: iterations,
        hasher: CryptoJS.algo.SHA256
      });

      const hashValue = hash.toString();

      // Use constant-time comparison to prevent timing attacks
      const isValid = this.constantTimeCompare(hashValue, storedHashValue);
      
      logger.info('[PasswordHasher] Password verification completed', { isValid });
      return isValid;
    } catch (error) {
      logger.error('[PasswordHasher] Failed to verify password:', error);
      return false;
    }
  }

  /**
   * Constant-time string comparison to prevent timing attacks
   * @param a - First string
   * @param b - Second string
   * @returns True if strings are equal, false otherwise
   */
  private static constantTimeCompare(a: string, b: string): boolean {
    if (a.length !== b.length) {
      return false;
    }

    let result = 0;
    for (let i = 0; i < a.length; i++) {
      result |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }

    return result === 0;
  }

  /**
   * Check if a stored hash is in the new secure format
   * @param storedHash - Hash to check
   * @returns True if hash is in secure format, false if plain text
   */
  static isSecureHash(storedHash: string): boolean {
    return storedHash.startsWith(this.HASH_PREFIX);
  }

  /**
   * Migrate a plain text password to secure hash format
   * @param plainTextPassword - Current plain text password
   * @returns New secure hash
   */
  static migratePlainTextPassword(plainTextPassword: string): string {
    logger.info('[PasswordHasher] Migrating plain text password to secure hash');
    return this.hashPassword(plainTextPassword);
  }

  /**
   * Return bytes from the platform CSPRNG. React Native installs
   * `crypto.getRandomValues` through the entrypoint polyfill.
   */
  private static getRandomBytes(length: number): Uint8Array {
    const cryptoObj =
      typeof globalThis !== 'undefined'
        ? (globalThis as unknown as {
            crypto?: { getRandomValues?: (array: Uint8Array) => Uint8Array };
          }).crypto
        : undefined;
    if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
      throw new Error('Secure random number generation is unavailable');
    }
    const bytes = new Uint8Array(length);
    try {
      cryptoObj.getRandomValues(bytes);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Secure random number generation failed: ${reason}`);
    }
    return bytes;
  }

  /**
   * Uniform random integer in [0, maxExclusive) using rejection sampling to
   * avoid the modulo bias present in `Math.floor(Math.random() * n)`.
   */
  private static secureRandomInt(maxExclusive: number): number {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
      throw new Error('secureRandomInt: maxExclusive must be a positive integer');
    }
    if (maxExclusive <= 256) {
      const limit = 256 - (256 % maxExclusive);
      while (true) {
        const b = this.getRandomBytes(1)[0];
        if (b < limit) {
          return b % maxExclusive;
        }
      }
    }
    const limit = 65536 - (65536 % maxExclusive);
    while (true) {
      const b = this.getRandomBytes(2);
      const v = (b[0] << 8) | b[1];
      if (v < limit) {
        return v % maxExclusive;
      }
    }
  }

  /**
   * Generate a secure random password
   * @param length - Password length (default: 16)
   * @returns Secure random password
   */
  static generateSecurePassword(length: number = 16): string {
    const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
    let password = '';
    
    // Ensure at least one character from each required category
    password += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[this.secureRandomInt(26)]; // Uppercase
    password += 'abcdefghijklmnopqrstuvwxyz'[this.secureRandomInt(26)]; // Lowercase
    password += '0123456789'[this.secureRandomInt(10)]; // Number
    password += '!@#$%^&*'[this.secureRandomInt(8)]; // Special character
    
    // Fill the rest with random characters
    for (let i = 4; i < length; i++) {
      password += charset[this.secureRandomInt(charset.length)];
    }
    
    // Unbiased Fisher-Yates shuffle driven by the CSPRNG (replaces the biased
    // `sort(() => Math.random() - 0.5)` comparator shuffle).
    const chars = password.split('');
    for (let i = chars.length - 1; i > 0; i--) {
      const j = this.secureRandomInt(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
  }

  /**
   * Validate password strength
   * @param password - Password to validate
   * @returns Validation result with details
   */
  static validatePasswordStrength(password: string): {
    isValid: boolean;
    score: number;
    feedback: string[];
  } {
    const feedback: string[] = [];
    let score = 0;

    // Length check
    if (password.length < 8) {
      feedback.push('Password must be at least 8 characters long');
    } else {
      score += Math.min(password.length - 8, 4); // Up to 4 points for length
    }

    // Character variety checks
    if (/[A-Z]/.test(password)) {
      score += 1;
    } else {
      feedback.push('Include at least one uppercase letter');
    }

    if (/[a-z]/.test(password)) {
      score += 1;
    } else {
      feedback.push('Include at least one lowercase letter');
    }

    if (/[0-9]/.test(password)) {
      score += 1;
    } else {
      feedback.push('Include at least one number');
    }

    if (/[^A-Za-z0-9]/.test(password)) {
      score += 1;
    } else {
      feedback.push('Include at least one special character');
    }

    // Common password check (basic)
    const commonPasswords = ['password', '123456', 'qwerty', 'admin', 'letmein'];
    if (commonPasswords.includes(password.toLowerCase())) {
      score -= 2;
      feedback.push('Avoid common passwords');
    }

    const isValid = score >= 3 && password.length >= 8;

    return {
      isValid,
      score: Math.max(0, score),
      feedback
    };
  }

  /**
   * Get hash metadata for debugging/migration
   * @param storedHash - Hash to analyze
   * @returns Hash metadata
   */
  static getHashMetadata(storedHash: string): {
    version: string;
    iterations: number;
    saltLength: number;
    hashLength: number;
    isSecure: boolean;
  } {
    if (!this.isSecureHash(storedHash)) {
      return {
        version: 'legacy',
        iterations: 0,
        saltLength: 0,
        hashLength: 0,
        isSecure: false
      };
    }

    const parts = storedHash.split('$');
    return {
      version: parts[0],
      iterations: parseInt(parts[1], 10),
      saltLength: parts[2].length,
      hashLength: parts[3].length,
      isSecure: true
    };
  }
} ;
  private static readonly HASH_KEY_SIZE_WORDS = this.HASH_LENGTH / 4;

  /**
   * Generate a cryptographically secure random salt
   */
  private static generateSalt(): string {
    return Array.from(this.getRandomBytes(this.SALT_LENGTH), byte =>
      byte.toString(16).padStart(2, '0')
    ).join('');
  }

  /**
   * Hash a password with salt using PBKDF2
   * @param password - Plain text password
   * @param salt - Salt (optional, will generate if not provided)
   * @returns Hashed password with salt and metadata
   */
  static hashPassword(password: string, salt?: string): string {
    try {
      // Generate salt if not provided
      const generatedSalt = salt || this.generateSalt();
      
      // Use PBKDF2 for secure password hashing
      const hash = CryptoJS.PBKDF2(password, generatedSalt, {
        keySize: this.HASH_LENGTH / 32, // 64 bytes = 512 bits
        iterations: this.ITERATIONS,
        hasher: CryptoJS.algo.SHA256
      });

      // Create hash string with metadata
      const hashString = `${this.HASH_PREFIX}${this.ITERATIONS}$${generatedSalt}$${hash.toString()}`;
      
      logger.info('[PasswordHasher] Password hashed successfully');
      return hashString;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.error('[PasswordHasher] Failed to hash password:', reason);
      throw new Error(`Failed to hash password: ${reason}`);
    }
  }

  /**
   * Verify a password against a stored hash
   * @param password - Plain text password to verify
   * @param storedHash - Stored hash string
   * @returns True if password matches, false otherwise
   */
  static verifyPassword(password: string, storedHash: string): boolean {
    try {
      // Check if this is a legacy plain text password
      if (!storedHash.startsWith(this.HASH_PREFIX)) {
        logger.warn('[PasswordHasher] Legacy plain text password detected');
        return false; // Don't allow plain text passwords
      }

      // Parse the stored hash
      const parts = storedHash.split('$');
      if (parts.length !== 4) {
        logger.error('[PasswordHasher] Invalid hash format');
        return false;
      }

      const version = parts[0];
      const iterations = parseInt(parts[1], 10);
      const salt = parts[2];
      const storedHashValue = parts[3];

      // Verify version
      if (version !== this.HASH_PREFIX.slice(0, -1)) {
        logger.error('[PasswordHasher] Unsupported hash version');
        return false;
      }

      // Hash the provided password with the same salt and iterations
      const hash = CryptoJS.PBKDF2(password, salt, {
        keySize: this.HASH_LENGTH / 32,
        iterations: iterations,
        hasher: CryptoJS.algo.SHA256
      });

      const hashValue = hash.toString();

      // Use constant-time comparison to prevent timing attacks
      const isValid = this.constantTimeCompare(hashValue, storedHashValue);
      
      logger.info('[PasswordHasher] Password verification completed', { isValid });
      return isValid;
    } catch (error) {
      logger.error('[PasswordHasher] Failed to verify password:', error);
      return false;
    }
  }

  /**
   * Constant-time string comparison to prevent timing attacks
   * @param a - First string
   * @param b - Second string
   * @returns True if strings are equal, false otherwise
   */
  private static constantTimeCompare(a: string, b: string): boolean {
    if (a.length !== b.length) {
      return false;
    }

    let result = 0;
    for (let i = 0; i < a.length; i++) {
      result |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }

    return result === 0;
  }

  /**
   * Check if a stored hash is in the new secure format
   * @param storedHash - Hash to check
   * @returns True if hash is in secure format, false if plain text
   */
  static isSecureHash(storedHash: string): boolean {
    return storedHash.startsWith(this.HASH_PREFIX);
  }

  /**
   * Migrate a plain text password to secure hash format
   * @param plainTextPassword - Current plain text password
   * @returns New secure hash
   */
  static migratePlainTextPassword(plainTextPassword: string): string {
    logger.info('[PasswordHasher] Migrating plain text password to secure hash');
    return this.hashPassword(plainTextPassword);
  }

  /**
   * Return bytes from the platform CSPRNG. React Native installs
   * `crypto.getRandomValues` through the entrypoint polyfill.
   */
  private static getRandomBytes(length: number): Uint8Array {
    const cryptoObj =
      typeof globalThis !== 'undefined'
        ? (globalThis as unknown as {
            crypto?: { getRandomValues?: (array: Uint8Array) => Uint8Array };
          }).crypto
        : undefined;
    if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
      throw new Error('Secure random number generation is unavailable');
    }
    const bytes = new Uint8Array(length);
    try {
      cryptoObj.getRandomValues(bytes);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Secure random number generation failed: ${reason}`);
    }
    return bytes;
  }

  /**
   * Uniform random integer in [0, maxExclusive) using rejection sampling to
   * avoid the modulo bias present in `Math.floor(Math.random() * n)`.
   */
  private static secureRandomInt(maxExclusive: number): number {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
      throw new Error('secureRandomInt: maxExclusive must be a positive integer');
    }
    if (maxExclusive <= 256) {
      const limit = 256 - (256 % maxExclusive);
      while (true) {
        const b = this.getRandomBytes(1)[0];
        if (b < limit) {
          return b % maxExclusive;
        }
      }
    }
    const limit = 65536 - (65536 % maxExclusive);
    while (true) {
      const b = this.getRandomBytes(2);
      const v = (b[0] << 8) | b[1];
      if (v < limit) {
        return v % maxExclusive;
      }
    }
  }

  /**
   * Generate a secure random password
   * @param length - Password length (default: 16)
   * @returns Secure random password
   */
  static generateSecurePassword(length: number = 16): string {
    const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
    let password = '';
    
    // Ensure at least one character from each required category
    password += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[this.secureRandomInt(26)]; // Uppercase
    password += 'abcdefghijklmnopqrstuvwxyz'[this.secureRandomInt(26)]; // Lowercase
    password += '0123456789'[this.secureRandomInt(10)]; // Number
    password += '!@#$%^&*'[this.secureRandomInt(8)]; // Special character
    
    // Fill the rest with random characters
    for (let i = 4; i < length; i++) {
      password += charset[this.secureRandomInt(charset.length)];
    }
    
    // Unbiased Fisher-Yates shuffle driven by the CSPRNG (replaces the biased
    // `sort(() => Math.random() - 0.5)` comparator shuffle).
    const chars = password.split('');
    for (let i = chars.length - 1; i > 0; i--) {
      const j = this.secureRandomInt(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
  }

  /**
   * Validate password strength
   * @param password - Password to validate
   * @returns Validation result with details
   */
  static validatePasswordStrength(password: string): {
    isValid: boolean;
    score: number;
    feedback: string[];
  } {
    const feedback: string[] = [];
    let score = 0;

    // Length check
    if (password.length < 8) {
      feedback.push('Password must be at least 8 characters long');
    } else {
      score += Math.min(password.length - 8, 4); // Up to 4 points for length
    }

    // Character variety checks
    if (/[A-Z]/.test(password)) {
      score += 1;
    } else {
      feedback.push('Include at least one uppercase letter');
    }

    if (/[a-z]/.test(password)) {
      score += 1;
    } else {
      feedback.push('Include at least one lowercase letter');
    }

    if (/[0-9]/.test(password)) {
      score += 1;
    } else {
      feedback.push('Include at least one number');
    }

    if (/[^A-Za-z0-9]/.test(password)) {
      score += 1;
    } else {
      feedback.push('Include at least one special character');
    }

    // Common password check (basic)
    const commonPasswords = ['password', '123456', 'qwerty', 'admin', 'letmein'];
    if (commonPasswords.includes(password.toLowerCase())) {
      score -= 2;
      feedback.push('Avoid common passwords');
    }

    const isValid = score >= 3 && password.length >= 8;

    return {
      isValid,
      score: Math.max(0, score),
      feedback
    };
  }

  /**
   * Get hash metadata for debugging/migration
   * @param storedHash - Hash to analyze
   * @returns Hash metadata
   */
  static getHashMetadata(storedHash: string): {
    version: string;
    iterations: number;
    saltLength: number;
    hashLength: number;
    isSecure: boolean;
  } {
    if (!this.isSecureHash(storedHash)) {
      return {
        version: 'legacy',
        iterations: 0,
        saltLength: 0,
        hashLength: 0,
        isSecure: false
      };
    }

    const parts = storedHash.split('$');
    return {
      version: parts[0],
      iterations: parseInt(parts[1], 10),
      saltLength: parts[2].length,
      hashLength: parts[3].length,
      isSecure: true
    };
  }
} 