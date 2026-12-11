// If you want to extend from app.json, you can import it here:
// const appJson = require('./app.json');

// Expo configuration for AirChainPay Wallet
module.exports = {
  expo: {
    name: "AirChainPay Wallet",
    slug: "airchainpay-wallet",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/images/icon.png",
    scheme: "airchainpay",
    userInterfaceStyle: "automatic",
    splash: {
      image: "./assets/images/splash-icon.png",
      resizeMode: "contain",
      backgroundColor: "#000000"
    },
    assetBundlePatterns: ["**/*"],
    plugins: [
      "expo-router",
      [
        "react-native-ble-plx",
        {
          "isBackgroundEnabled": true,
          "modes": ["central"]
        }
      ]
    ],
    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.airchainpay.wallet",
      buildNumber: "1",
      infoPlist: {
        NSBluetoothAlwaysUsageDescription: "AirChainPay uses Bluetooth to exchange signed test transactions.",
      }
    },
    android: {
      adaptiveIcon: {
        foregroundImage: "./assets/images/adaptive-icon.png",
        backgroundColor: "#000000"
      },
      package: "com.airchainpay.wallet",
      versionCode: 1,
      permissions: [
        "BLUETOOTH",
        "BLUETOOTH_ADMIN",
        "BLUETOOTH_SCAN",
        "BLUETOOTH_CONNECT",
        "BLUETOOTH_ADVERTISE",
        "ACCESS_COARSE_LOCATION",
        "ACCESS_FINE_LOCATION",
        "USE_BIOMETRIC",
        "USE_FINGERPRINT"
      ]
    },
    web: {
      favicon: "./assets/images/favicon.png"
    },
    extra: {
      eas: {
        projectId: "6ddaf098-0540-4a9e-befa-09814a2e6e45"
      },
      BASE_SEPOLIA_RPC_URL: process.env.BASE_SEPOLIA_RPC_URL || "https://sepolia.base.org"
    }
  }
}; 