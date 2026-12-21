// Metro must watch the shared rules in ../../lib so the app can import them with "@core/...".
const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const config = getDefaultConfig(__dirname);

config.watchFolders = [...(config.watchFolders ?? []), path.join(root, "lib")];
// The app's own packages win over the web app's (React for the web is a different copy).
config.resolver.nodeModulesPaths = [path.resolve(__dirname, "node_modules"), path.join(root, "node_modules")];
config.resolver.disableHierarchicalLookup = false;

module.exports = config;
