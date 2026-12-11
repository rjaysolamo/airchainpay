import Constants from 'expo-constants';

export const DEFAULT_CHAIN_ID = 'base_sepolia';

const rpcUrl =
  Constants.expoConfig?.extra?.BASE_SEPOLIA_RPC_URL || 'https://sepolia.base.org';

export const SUPPORTED_CHAINS = {
  [DEFAULT_CHAIN_ID]: {
    id: DEFAULT_CHAIN_ID,
    name: 'Base Sepolia',
    chainId: 84532,
    rpcUrl,
    backupRpcUrls: ['https://base-sepolia-rpc.publicnode.com'],
    nativeCurrency: {
      name: 'Ethereum',
      symbol: 'ETH',
      decimals: 18,
    },
    blockExplorer: 'https://sepolia.basescan.org',
    type: 'evm',
  },
} as const;
