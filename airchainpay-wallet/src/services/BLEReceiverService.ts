import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { Buffer } from 'buffer';
import { ethers } from 'ethers';
import { SUPPORTED_CHAINS } from '../constants/AppConfig';
import { logger } from '../utils/Logger';

const SERVICE_UUID = '0000abcd-0000-1000-8000-00805f9b34fb';
const CHARACTERISTIC_UUID = '0000abce-0000-1000-8000-00805f9b34fb';

interface GattServerModule {
  startServer(deviceName: string, metadata: string): Promise<boolean>;
  sendNotification(deviceAddress: string, payloadBase64: string): Promise<boolean>;
  stopServer(): Promise<boolean>;
}

interface GattWriteEvent {
  deviceAddress: string;
  payloadBase64: string;
}

interface ReceiverMetadata {
  walletAddress: string;
  amount: string;
  token: 'ETH';
  chainId: 'base_sepolia';
}

interface BLEChunkFrame {
  t?: string;
  id?: string;
  i?: number;
  n?: number;
  d?: string;
}

function parseChunkFrame(raw: string): BLEChunkFrame | null {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null ? value as BLEChunkFrame : null;
  } catch {
    return null;
  }
}

export class BLEReceiverService {
  private static instance: BLEReceiverService | null = null;
  private module = NativeModules.AirChainPayGattServer as GattServerModule | undefined;
  private subscription: { remove: () => void } | null = null;
  private isRunning = false;
  private processing = new Set<string>();
  private chunks = new Map<string, { total: number; parts: Map<number, string>; createdAt: number }>();

  static getInstance(): BLEReceiverService {
    if (!this.instance) this.instance = new BLEReceiverService();
    return this.instance;
  }

  async start(metadata: ReceiverMetadata): Promise<void> {
    if (Platform.OS !== 'android' || !this.module) {
      throw new Error('The BLE GATT receiver is currently supported on Android only');
    }
    if (!ethers.isAddress(metadata.walletAddress) || metadata.token !== 'ETH' || metadata.chainId !== 'base_sepolia') {
      throw new Error('Invalid receiver configuration');
    }
    if (!/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/.test(metadata.amount) || ethers.parseEther(metadata.amount) <= 0n) {
      throw new Error('Enter a valid positive ETH amount with up to 18 decimals');
    }

    this.stopListener();
    const emitter = new NativeEventEmitter(NativeModules.AirChainPayGattServer);
    this.subscription = emitter.addListener('AirChainPayGattWrite', (event: GattWriteEvent) => {
      void this.handleWrite(event, metadata);
    });
    const deviceName = 'AirChainPay';
    try {
      await this.module.startServer(deviceName, JSON.stringify(metadata));
      this.isRunning = true;
      logger.info('[BLE Receiver] GATT server and connectable advertisement started');
    } catch (error) {
      this.stopListener();
      throw error;
    }
  }

  async stop(): Promise<void> {
    this.stopListener();
    if (this.module && this.isRunning) await this.module.stopServer();
    this.isRunning = false;
    this.chunks.clear();
    this.processing.clear();
  }

  private stopListener(): void {
    this.subscription?.remove();
    this.subscription = null;
  }

  private async handleWrite(event: GattWriteEvent, metadata: ReceiverMetadata): Promise<void> {
    if (!this.module || !event.deviceAddress) return;
    try {
      const wire = Buffer.from(event.payloadBase64, 'base64').toString('utf8');
      let decoded = wire;
      let frame = parseChunkFrame(wire);
      if (!frame) {
        decoded = Buffer.from(wire, 'base64').toString('utf8');
        frame = parseChunkFrame(decoded);
      }
      if (frame?.t === 'end') return;
      if (frame?.t === 'chunk') {
        if (
          typeof frame.id !== 'string' ||
          !Number.isInteger(frame.i) ||
          !Number.isInteger(frame.n) ||
          typeof frame.d !== 'string' ||
          frame.n! < 1 ||
          frame.n! > 64 ||
          frame.i! < 0 ||
          frame.i! >= frame.n! ||
          frame.d.length > 60
        ) {
          throw new Error('Invalid BLE transaction frame');
        }
        for (const [chunkKey, chunk] of this.chunks) {
          if (Date.now() - chunk.createdAt > 120_000) this.chunks.delete(chunkKey);
        }
        const key = `${event.deviceAddress}:${frame.id}`;
        let pending = this.chunks.get(key);
        if (!pending && this.chunks.size >= 8) throw new Error('Too many incomplete BLE messages');
        if (!pending || Date.now() - pending.createdAt > 120_000 || pending.total !== frame.n) {
          pending = { total: frame.n!, parts: new Map<number, string>(), createdAt: Date.now() };
          this.chunks.set(key, pending);
        }
        pending.parts.set(frame.i!, frame.d);
        if (pending.parts.size !== pending.total) return;
        decoded = Buffer.from(
          Array.from({ length: pending.total }, (_, index) => pending!.parts.get(index) || '').join(''),
          'base64'
        ).toString('utf8');
        this.chunks.delete(key);
      } else if (!decoded.trim().startsWith('{')) {
        decoded = Buffer.from(decoded, 'base64').toString('utf8');
      }

      const raw = decoded;
      if (raw.length > 4096) throw new Error('Transaction payload is too large');
      const request = JSON.parse(raw) as { type?: string; signedTx?: string };
      if (request.type !== 'signed_transaction' || typeof request.signedTx !== 'string' || !ethers.isHexString(request.signedTx)) {
        throw new Error('Invalid signed transaction request');
      }
      if (this.processing.has(event.deviceAddress)) return;
      this.processing.add(event.deviceAddress);

      try {
        const transaction = ethers.Transaction.from(request.signedTx);
        const expectedValue = ethers.parseEther(metadata.amount);
        if (
          transaction.type !== 2 ||
          transaction.chainId !== 84532n ||
          !transaction.from ||
          !transaction.to ||
          ethers.getAddress(transaction.to) !== ethers.getAddress(metadata.walletAddress) ||
          transaction.value !== expectedValue ||
          transaction.data !== '0x' ||
          !transaction.hash
        ) {
          throw new Error('Signed transaction does not match the advertised Base Sepolia ETH payment');
        }

        const chain = SUPPORTED_CHAINS.base_sepolia;
        const endpoints = [chain.rpcUrl, ...chain.backupRpcUrls];
        let receipt: ethers.TransactionReceipt | null = null;
        let broadcastHash = '';
        let lastError: unknown;
        for (const endpoint of endpoints) {
          const provider = new ethers.JsonRpcProvider(endpoint);
          try {
            const network = await provider.getNetwork();
            if (network.chainId !== 84532n) throw new Error('RPC endpoint is not Base Sepolia');
            const response = await provider.broadcastTransaction(request.signedTx);
            if (response.hash.toLowerCase() !== transaction.hash.toLowerCase()) {
              throw new Error('RPC returned a transaction hash that differs from the signed payload');
            }
            broadcastHash = response.hash;
            receipt = await response.wait(1, 120_000);
            if (receipt?.status !== 1) throw new Error('Transaction did not receive a successful Base Sepolia receipt');
            break;
          } catch (error) {
            lastError = error;
            if (broadcastHash) break;
          } finally {
            await provider.destroy();
          }
        }
        if (!receipt || receipt.status !== 1 || !broadcastHash) {
          throw lastError instanceof Error ? lastError : new Error('Unable to confirm transaction on Base Sepolia');
        }

        await this.notify(event.deviceAddress, {
          type: 'transaction_confirmation',
          transactionHash: broadcastHash,
          confirmed: true,
          blockNumber: receipt.blockNumber
        });
        logger.info('[BLE Receiver] Transaction confirmed', { transactionHash: broadcastHash });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.error('[BLE Receiver] Transaction rejected or failed:', message);
        await this.notify(event.deviceAddress, { type: 'error', message });
      } finally {
        this.processing.delete(event.deviceAddress);
      }
    } catch (error) {
      logger.warn('[BLE Receiver] Invalid BLE frame:', error instanceof Error ? error.message : String(error));
    }
  }

  private async notify(deviceAddress: string, payload: Record<string, unknown>): Promise<void> {
    if (!this.module) return;
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
    await this.module.sendNotification(deviceAddress, encoded);
  }

  static getUuids(): { service: string; characteristic: string } {
    return { service: SERVICE_UUID, characteristic: CHARACTERISTIC_UUID };
  }
}
