import { NativeMetro } from "@effect/ui-native/node"
import ExpoMetro from "expo/metro-config"

// Expo's config detects the workspace, so Metro also watches ../src/shared.
// A release build is pre-bundled with Vite, which tree-shakes `effect`.
export default NativeMetro.withEffectUi(ExpoMetro.getDefaultConfig(import.meta.dirname))
