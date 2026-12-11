import Constants from 'expo-constants';

export type ChainType = 'evm';

export interface ChainConfig {
  id: string;
  name: string;
  chainId: number;
  rpcUrl: string;
  backupRpcUrls?: string[];
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
  blockExplorer: string;
  type: ChainType;
}

export const DEFAULT_CHAIN_ID = 'base_sepolia';

const baseSepoliaRpcUrl =
  Constants.expoConfig?.extra?.BASE_SEPOLIA_RPC_URL || 'https://sepolia.base.org';

export const SUPPORTED_CHAINS: Record<string, ChainConfig> = {
  [DEFAULT_CHAIN_ID]: {
    id: DEFAULT_CHAIN_ID,
    name: 'Base Sepolia',
    chainId: 84532,
    rpcUrl: baseSepoliaRpcUrl,
    backupRpcUrls: ['https://base-sepolia-rpc.publicnode.com'],
    nativeCurrency: {
      name: 'Ethereum',
      symbol: 'ETH',
      decimals: 18,
    },
    blockExplorer: 'https://sepolia.basescan.org',
    type: 'evm',
  },
};

export const DEFAULT_CHAIN_CONFIG = SUPPORTED_CHAINS[DEFAULT_CHAIN_ID];
export const DEFAULT_RPC_URL = DEFAULT_CHAIN_CONFIG.rpcUrl;

export const STORAGE_KEYS = {
  SELECTED_CHAIN: 'selected_chain',
} as const;
