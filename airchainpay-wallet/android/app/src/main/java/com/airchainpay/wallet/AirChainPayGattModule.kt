package com.airchainpay.wallet

import android.Manifest
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothGattServer
import android.bluetooth.BluetoothGattServerCallback
import android.bluetooth.BluetoothGattService
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.content.pm.PackageManager
import android.os.Build
import android.os.ParcelUuid
import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.UUID

class AirChainPayGattModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  companion object {
    private val SERVICE_UUID: UUID = UUID.fromString("0000abcd-0000-1000-8000-00805f9b34fb")
    private val CHARACTERISTIC_UUID: UUID = UUID.fromString("0000abce-0000-1000-8000-00805f9b34fb")
    private val CCCD_UUID: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
  }

  private val bluetoothManager = context.getSystemService(BluetoothManager::class.java)
  private var gattServer: BluetoothGattServer? = null
  private var advertiser: android.bluetooth.le.BluetoothLeAdvertiser? = null
  private var advertiseCallback: AdvertiseCallback? = null
  private var characteristic: BluetoothGattCharacteristic? = null
  private val connectedDevices = mutableMapOf<String, BluetoothDevice>()
  private var metadata = "{}"
  private var previousDeviceName: String? = null
  private var pendingStartPromise: Promise? = null

  override fun getName(): String = "AirChainPayGattServer"

  private fun hasPermission(permission: String): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
      reactApplicationContext.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

  private fun requireBluetoothPermissions() {
    if (!hasPermission(Manifest.permission.BLUETOOTH_CONNECT) ||
      !hasPermission(Manifest.permission.BLUETOOTH_ADVERTISE)) {
      throw SecurityException("Bluetooth Connect and Advertise permissions are required")
    }
  }

  @ReactMethod
  fun startServer(deviceName: String, receiverMetadata: String, promise: Promise) {
    try {
      requireBluetoothPermissions()
      val adapter = bluetoothManager?.adapter
        ?: throw IllegalStateException("Bluetooth adapter is unavailable")
      if (!adapter.isEnabled) throw IllegalStateException("Bluetooth is disabled")
      if (gattServer != null) {
        promise.resolve(true)
        return
      }
      metadata = receiverMetadata
      previousDeviceName = adapter.name
      adapter.name = deviceName.take(248)

      val service = BluetoothGattService(SERVICE_UUID, BluetoothGattService.SERVICE_TYPE_PRIMARY)
      val gattCharacteristic = BluetoothGattCharacteristic(
        CHARACTERISTIC_UUID,
        BluetoothGattCharacteristic.PROPERTY_READ or
          BluetoothGattCharacteristic.PROPERTY_WRITE or
          BluetoothGattCharacteristic.PROPERTY_NOTIFY,
        BluetoothGattCharacteristic.PERMISSION_READ or
          BluetoothGattCharacteristic.PERMISSION_WRITE
      )
      gattCharacteristic.addDescriptor(
        BluetoothGattDescriptor(
          CCCD_UUID,
          BluetoothGattDescriptor.PERMISSION_READ or BluetoothGattDescriptor.PERMISSION_WRITE
        )
      )
      characteristic = gattCharacteristic
      service.addCharacteristic(gattCharacteristic)

      gattServer = bluetoothManager.openGattServer(reactApplicationContext, callback)
        ?: throw IllegalStateException("Unable to open BLE GATT server")
      pendingStartPromise = promise
      if (!gattServer!!.addService(service)) {
        pendingStartPromise = null
        throw IllegalStateException("Unable to register AirChainPay GATT service")
      }
    } catch (error: Exception) {
      stopServerInternal()
      promise.reject("BLE_GATT_START_FAILED", error.message, error)
    }
  }

  @ReactMethod
  fun sendNotification(deviceAddress: String, payloadBase64: String, promise: Promise) {
    try {
      requireBluetoothPermissions()
      val device = connectedDevices[deviceAddress]
        ?: throw IllegalStateException("Receiver device is no longer connected")
      val gatt = gattServer ?: throw IllegalStateException("GATT server is not running")
      val target = characteristic ?: throw IllegalStateException("GATT characteristic is unavailable")
      target.value = Base64.decode(payloadBase64, Base64.DEFAULT)
      val accepted = gatt.notifyCharacteristicChanged(device, target, false)
      if (!accepted) throw IllegalStateException("BLE notification was rejected")
      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("BLE_NOTIFY_FAILED", error.message, error)
    }
  }

  @ReactMethod
  fun stopServer(promise: Promise) {
    try {
      stopServerInternal()
      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("BLE_GATT_STOP_FAILED", error.message, error)
    }
  }

  private fun stopServerInternal() {
    try {
      advertiseCallback?.let { advertiser?.stopAdvertising(it) }
    } catch (_: Exception) {}
    advertiseCallback = null
    pendingStartPromise = null
    advertiser = null
    try {
      gattServer?.clearServices()
      gattServer?.close()
    } catch (_: Exception) {}
    gattServer = null
    characteristic = null
    connectedDevices.clear()
    try {
      val adapter = bluetoothManager?.adapter
      if (adapter != null && previousDeviceName != null && hasPermission(Manifest.permission.BLUETOOTH_CONNECT)) {
        adapter.name = previousDeviceName
      }
    } catch (_: Exception) {}
    previousDeviceName = null
  }

  private fun startAdvertising(promise: Promise) {
    try {
      val adapter = bluetoothManager?.adapter
        ?: throw IllegalStateException("Bluetooth adapter is unavailable")
      advertiser = adapter.bluetoothLeAdvertiser
        ?: throw IllegalStateException("BLE peripheral advertising is not supported")
      advertiseCallback = object : AdvertiseCallback() {
        override fun onStartSuccess(settingsInEffect: AdvertiseSettings) {
          promise.resolve(true)
        }

        override fun onStartFailure(errorCode: Int) {
          stopServerInternal()
          promise.reject("BLE_ADVERTISE_FAILED", "BLE advertising failed: $errorCode")
        }
      }
      val settings = AdvertiseSettings.Builder()
        .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
        .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
        .setConnectable(true)
        .setTimeout(0)
        .build()
      val data = AdvertiseData.Builder()
        .addServiceUuid(ParcelUuid(SERVICE_UUID))
        .setIncludeDeviceName(false)
        .build()
      val scanResponse = AdvertiseData.Builder()
        .setIncludeDeviceName(true)
        .build()
      advertiser!!.startAdvertising(settings, data, scanResponse, advertiseCallback)
    } catch (error: Exception) {
      stopServerInternal()
      promise.reject("BLE_ADVERTISE_FAILED", error.message, error)
    }
  }

  private val callback = object : BluetoothGattServerCallback() {
    override fun onServiceAdded(status: Int, service: BluetoothGattService) {
      val promise = pendingStartPromise ?: return
      pendingStartPromise = null
      if (status != BluetoothGatt.GATT_SUCCESS) {
        stopServerInternal()
        promise.reject("BLE_GATT_SERVICE_FAILED", "Unable to register AirChainPay GATT service: $status")
      } else {
        startAdvertising(promise)
      }
    }

    override fun onConnectionStateChange(device: BluetoothDevice, status: Int, newState: Int) {
      if (newState == BluetoothProfile.STATE_CONNECTED) {
        connectedDevices[device.address] = device
      } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
        connectedDevices.remove(device.address)
      }
    }

    override fun onCharacteristicReadRequest(
      device: BluetoothDevice,
      requestId: Int,
      offset: Int,
      requestedCharacteristic: BluetoothGattCharacteristic
    ) {
      if (requestedCharacteristic.uuid != CHARACTERISTIC_UUID) {
        gattServer?.sendResponse(device, requestId, BluetoothGatt.GATT_REQUEST_NOT_SUPPORTED, 0, null)
        return
      }
      val bytes = metadata.toByteArray(Charsets.UTF_8)
      if (offset > bytes.size) {
        gattServer?.sendResponse(device, requestId, BluetoothGatt.GATT_INVALID_OFFSET, offset, null)
      } else {
        gattServer?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, bytes.copyOfRange(offset, bytes.size))
      }
    }

    override fun onCharacteristicWriteRequest(
      device: BluetoothDevice,
      requestId: Int,
      requestedCharacteristic: BluetoothGattCharacteristic,
      preparedWrite: Boolean,
      responseNeeded: Boolean,
      offset: Int,
      value: ByteArray
    ) {
      if (requestedCharacteristic.uuid != CHARACTERISTIC_UUID || preparedWrite || offset != 0 || value.isEmpty() || value.size > 4096) {
        if (responseNeeded) gattServer?.sendResponse(device, requestId, BluetoothGatt.GATT_INVALID_ATTRIBUTE_LENGTH, 0, null)
        return
      }
      if (responseNeeded) gattServer?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, 0, null)
      val event = Arguments.createMap().apply {
        putString("deviceAddress", device.address)
        putString("payloadBase64", Base64.encodeToString(value, Base64.NO_WRAP))
      }
      reactApplicationContext.runOnUiQueueThread {
        reactApplicationContext
          .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit("AirChainPayGattWrite", event)
      }
    }

    override fun onDescriptorWriteRequest(
      device: BluetoothDevice,
      requestId: Int,
      descriptor: BluetoothGattDescriptor,
      preparedWrite: Boolean,
      responseNeeded: Boolean,
      offset: Int,
      value: ByteArray
    ) {
      if (descriptor.uuid != CCCD_UUID || preparedWrite || offset != 0) {
        if (responseNeeded) gattServer?.sendResponse(device, requestId, BluetoothGatt.GATT_REQUEST_NOT_SUPPORTED, 0, null)
        return
      }
      descriptor.value = value
      if (responseNeeded) gattServer?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, 0, null)
    }
  }

  @ReactMethod
  fun addListener(eventName: String) {}

  @ReactMethod
  fun removeListeners(count: Int) {}
}
