import { Buffer } from 'buffer';
import { Device } from 'react-native-ble-plx';
import { ethers } from 'ethers';
import { logger } from '../../utils/Logger';
import {
  BluetoothManager,
  AIRCHAINPAY_SERVICE_UUID,
  AIRCHAINPAY_CHARACTERISTIC_UUID
} from '../../bluetooth/BluetoothManager';
import { MultiChainWalletManager } from '../../wallet/MultiChainWalletManager';
import { BASE_SEPOLIA_CONFIG, DEFAULT_CHAIN_ID } from '../../constants/AppConfig';

export interface BLEPaymentRequest {
  to: string;
  amount: string;
  chainId: string;
  transport: 'ble';
  device: Device;
}

export interface EnhancedPaymentResult {
  status: 'confirmed';
  transport: 'ble';
  deviceId: string;
  deviceName?: string;
  transactionHash: string;
  paymentConfirmed: true;
  timestamp: number;
  metadata: { to: string; amount: string; chainId: string };
}

export class BLETransport {
  private bluetoothManager = BluetoothManager.getInstance();
  private walletManager = MultiChainWalletManager.getInstance();

  async send(request: BLEPaymentRequest): Promise<EnhancedPaymentResult> {
    const { to, amount, chainId, device } = request;
    if (chainId !== DEFAULT_CHAIN_ID || !ethers.isAddress(to)) {
      throw new Error('A valid Base Sepolia recipient is required');
    }
    if (!/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/.test(amount) || ethers.parseEther(amount) <= 0n) {
      throw new Error('Enter a positive ETH amount with up to 18 decimal places');
    }
    if (!device?.id) throw new Error('A BLE receiver must be selected');

    const chain = BASE_SEPOLIA_CONFIG;
    const provider = new ethers.JsonRpcProvider(chain.rpcUrl);
    try {
      const network = await provider.getNetwork();
      if (network.chainId !== 84532n) throw new Error('RPC endpoint is not Base Sepolia');

      if (!this.bluetoothManager.isBleAvailable() || !(await this.bluetoothManager.isBluetoothEnabled())) {
        throw new Error('Bluetooth is unavailable or disabled');
      }
      let connected = device;
      if (!this.bluetoothManager.isDeviceConnected(device.id)) {
        connected = await this.bluetoothManager.connectToDevice(device);
      }

      const metadataCharacteristic = await connected.readCharacteristicForService(
        AIRCHAINPAY_SERVICE_UUID,
        AIRCHAINPAY_CHARACTERISTIC_UUID
      );
      if (!metadataCharacteristic.value) throw new Error('Receiver did not provide its payment details');
      const receiver = JSON.parse(Buffer.from(metadataCharacteristic.value, 'base64').toString('utf8')) as {
        walletAddress?: string;
        amount?: string;
        token?: string;
        chainId?: string;
      };
      if (
        receiver.token !== 'ETH' ||
        receiver.chainId !== 'base_sepolia' ||
        !receiver.walletAddress ||
        !ethers.isAddress(receiver.walletAddress) ||
        ethers.getAddress(receiver.walletAddress) !== ethers.getAddress(to) ||
        receiver.amount !== amount
      ) {
        throw new Error('Receiver details changed or do not match the payment confirmation');
      }

      const from = await this.walletManager.getWalletAddress();
      const value = ethers.parseEther(amount);
      const [nonce, feeData, estimatedGas, balance] = await Promise.all([
        provider.getTransactionCount(from, 'pending'),
        provider.getFeeData(),
        provider.estimateGas({ from, to, value, data: '0x' }),
        provider.getBalance(from, 'pending')
      ]);
      if (feeData.maxFeePerGas === null || feeData.maxPriorityFeePerGas === null) {
        throw new Error('Base Sepolia did not provide EIP-1559 fee data');
      }
      const gasLimit = (estimatedGas * 120n) / 100n;
      const requiredBalance = value + gasLimit * feeData.maxFeePerGas;
      if (balance < requiredBalance) {
        throw new Error('Insufficient Base Sepolia ETH for the payment and maximum network fee');
      }

      const signedTx = await this.walletManager.signTransaction({
        type: 2,
        chainId: 84532,
        nonce,
        to: ethers.getAddress(to),
        value,
        data: '0x',
        gasLimit,
        maxFeePerGas: feeData.maxFeePerGas,
        maxPriorityFeePerGas: feeData.maxPriorityFeePerGas
      }, chainId);
      const signed = ethers.Transaction.from(signedTx);
      if (
        !signed.hash ||
        signed.chainId !== 84532n ||
        signed.from !== ethers.getAddress(from) ||
        signed.to !== ethers.getAddress(to) ||
        signed.value !== value ||
        signed.data !== '0x'
      ) {
        throw new Error('Locally signed transaction failed validation');
      }

      let response: { type: string; transactionHash?: string; confirmed?: boolean; message?: string };
      try {
        response = await this.waitForReceiverConfirmation(connected, signedTx);
      } catch (error) {
        // The receiver may have broadcast and confirmed the transaction even if
        // its BLE notification was lost. The locally derived hash is authoritative.
        const recoveredReceipt = await provider.waitForTransaction(signed.hash, 1, 120_000);
        if (!recoveredReceipt || recoveredReceipt.status !== 1) throw error;
        response = {
          type: 'transaction_confirmation',
          transactionHash: signed.hash,
          confirmed: true
        };
      }
      if (response.type === 'error') throw new Error(response.message || 'Receiver rejected the transaction');
      if (
        response.type !== 'transaction_confirmation' ||
        response.confirmed !== true ||
        typeof response.transactionHash !== 'string' ||
        response.transactionHash.toLowerCase() !== signed.hash.toLowerCase()
      ) {
        throw new Error('Receiver response does not match the locally signed transaction');
      }

      const receipt = await provider.waitForTransaction(signed.hash, 1, 120_000);
      if (!receipt || receipt.status !== 1) {
        throw new Error('Transaction was not confirmed successfully on Base Sepolia');
      }
      const mined = await provider.getTransaction(signed.hash);
      if (
        !mined ||
        mined.chainId !== 84532n ||
        !mined.to ||
        ethers.getAddress(mined.to) !== ethers.getAddress(to) ||
        mined.value !== value ||
        mined.data !== '0x'
      ) {
        throw new Error('Mined transaction does not match the confirmed payment');
      }

      return {
        status: 'confirmed',
        transport: 'ble',
        deviceId: device.id,
        deviceName: device.name || device.localName || undefined,
        transactionHash: signed.hash,
        paymentConfirmed: true,
        timestamp: Date.now(),
        metadata: { to: ethers.getAddress(to), amount, chainId }
      };
    } catch (error) {
      logger.error('[BLETransport] Payment failed:', error);
      throw new Error(`BLE payment failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      await provider.destroy();
    }
  }

  private async waitForReceiverConfirmation(
    device: Device,
    signedTx: string
  ): Promise<{ type: string; transactionHash?: string; confirmed?: boolean; message?: string }> {
    return new Promise((resolve, reject) => {
      let settled = false;
      let subscription: { remove: () => void } | null = null;
      const timeout = setTimeout(() => finish(new Error('Receiver confirmation timed out')), 150_000);
      const finish = (error?: Error, value?: { type: string; transactionHash?: string; confirmed?: boolean; message?: string }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        subscription?.remove();
        if (error) reject(error);
        else if (value) resolve(value);
      };

      void this.bluetoothManager.listenForData(
        device.id,
        AIRCHAINPAY_SERVICE_UUID,
        AIRCHAINPAY_CHARACTERISTIC_UUID,
        (data) => {
          try {
            const message = JSON.parse(data) as { type?: string; transactionHash?: string; confirmed?: boolean; message?: string };
            if (message.type === 'transaction_confirmation' || message.type === 'error') {
              finish(undefined, {
                type: message.type,
                transactionHash: message.transactionHash,
                confirmed: message.confirmed,
                message: message.message
              });
            }
          } catch {
            // Ignore malformed BLE notifications.
          }
        }
      ).then((value) => {
        subscription = value;
        const payload = JSON.stringify({ type: 'signed_transaction', signedTx });
        const payloadBase64 = Buffer.from(payload, 'utf8').toString('base64');
        void this.bluetoothManager.sendLargeDataToDevice(
          device.id,
          AIRCHAINPAY_SERVICE_UUID,
          AIRCHAINPAY_CHARACTERISTIC_UUID,
          payloadBase64
        ).catch((error: unknown) => finish(error instanceof Error ? error : new Error(String(error))));
      }).catch((error: unknown) => finish(error instanceof Error ? error : new Error(String(error))));
    });
  }
}
