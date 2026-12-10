import "dotenv/config";
import { defineConfig } from "hardhat/config";
import hardhatToolboxMochaEthers from "@nomicfoundation/hardhat-toolbox-mocha-ethers";

const privateKey = process.env.PRIVATE_KEY;
const accounts = privateKey ? [privateKey] : [];

const httpNetwork = (
  url: string,
  chainId: number,
  gasPrice: number,
  chainType: "l1" | "op" | "generic" = "generic",
) => ({
  type: "http" as const,
  chainType,
  url,
  chainId,
  accounts,
  gasPrice,
});

export default defineConfig({
  plugins: [hardhatToolboxMochaEthers],
  solidity: {
    version: "0.8.28",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      viaIR: true,
    },
  },
  networks: {
    hardhatMainnet: {
      type: "edr-simulated",
      chainType: "l1",
    },
    base_sepolia: httpNetwork(
      process.env.BASE_SEPOLIA_RPC_URL || "https://sepolia.base.org",
      84532,
      1_000_000_000,
      "op",
    ),
    core_testnet: httpNetwork(
      process.env.CORE_TESTNET_RPC_URL || "https://rpc.test2.btcs.network",
      1114,
      10_000_000_000,
    ),
    lisk_sepolia: httpNetwork(
      process.env.LISK_SEPOLIA_RPC_URL || "https://rpc.sepolia-api.lisk.com",
      4202,
      1_000_000_000,
    ),
    holesky: httpNetwork(
      process.env.HOLESKY_RPC_URL || "https://ethereum-holesky-rpc.publicnode.com/",
      17000,
      1_000_000_000,
      "l1",
    ),
    core_mainnet: httpNetwork(
      process.env.CORE_MAINNET_RPC_URL || "https://rpc.coredao.org",
      1116,
      30_000_000_000,
    ),
    localhost: {
      type: "http",
      chainType: "generic",
      url: "http://127.0.0.1:8545",
      chainId: 31337,
      accounts,
    },
  },
  paths: {
    sources: "./contracts",
    tests: {
      mocha: "./test",
    },
    cache: "./cache",
    artifacts: "./artifacts",
  },
  test: {
    mocha: {
      timeout: 60_000,
      parallel: false,
    },
  },
});
