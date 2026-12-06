// Learn more https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require("expo/metro-config");

// Metro's lazy bundling omits the expo-sqlite web worker from the graph, then
// the serializer fails with "Worker chunk not found" during web static rendering.
// Disable lazy bundling for this project (read by Expo CLI at startup).
process.env.EXPO_NO_METRO_LAZY = "1";

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// expo-sqlite ships its web build as a WebAssembly module loaded by a worker.
config.resolver.assetExts.push("wasm");

// SharedArrayBuffer (required by the expo-sqlite web worker) needs these headers.
config.server.enhanceMiddleware = (middleware) => {
  return (req, res, next) => {
    res.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    return middleware(req, res, next);
  };
};

module.exports = config;
