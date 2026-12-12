/**
 * Base Sepolia RPC configuration.
 */

export const BASE_SEPOLIA_RPC_URL =
  process.env.BASE_SEPOLIA_RPC_URL || 'https://sepolia.base.org';

export const getRpcUrl = (chainId: string): string => {
  if (chainId !== 'base_sepolia') {
    throw new Error(`Unsupported network: ${chainId}`);
  }
  return BASE_SEPOLIA_RPC_URL;
};
