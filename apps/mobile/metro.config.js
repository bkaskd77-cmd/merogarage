// Default Expo config, plus .wasm files so expo-sqlite can bundle for the browser preview (dev only).
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push("wasm");

module.exports = config;
