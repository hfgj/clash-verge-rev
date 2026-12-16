import fs from 'node:fs'
import path from 'node:path'

const read = (file) => fs.readFileSync(file, 'utf8')
const rustFiles = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return rustFiles(full)
    return entry.name.endsWith('.rs') ? [full] : []
  })
const fail = (message) => {
  console.error(`[HFGJ CHECK] ${message}`)
  process.exitCode = 1
}
const pass = (message) => console.log(`[HFGJ CHECK] OK: ${message}`)

const packageJson = JSON.parse(read('package.json'))
const tauriConfig = JSON.parse(read('src-tauri/tauri.conf.json'))
const cargoToml = read('src-tauri/Cargo.toml')
const cargoLock = read('Cargo.lock')
const enhance = read('crates/clash-verge-config-render/src/lib.rs')
const tun = read('crates/clash-verge-config-render/src/tun.rs')
const dns = read('src-tauri/src/utils/resolve/dns.rs')
const release = read('.github/workflows/release.yml')
const releaseVersion = read('scripts/release-version.mjs')
const prebuild = read('scripts/prebuild.mjs')
const coreUpgrade = read('src-tauri/src/feat/core_upgrade.rs')
const macosConfig = JSON.parse(read('src-tauri/tauri.macos.conf.json'))
const autobuild = read('.github/workflows/autobuild.yml')
const devWorkflow = read('.github/workflows/dev.yml')
const upstreamSync = read('.github/workflows/hfgj-upstream-sync.yml')
const hfgjCheckWorkflow = read('.github/workflows/hfgj-check.yml')
const hfgjMacosSmoke = read('.github/workflows/hfgj-macos-smoke.yml')
const releaseHelper = read('scripts/hfgj-release.mjs')
const patchRelease = read('.github/workflows/hfgj-patch-release.yml')
const updaterScript = read('scripts/updater.mjs')
const fixedWebviewUpdaterScript = read('scripts/updater-fixed-webview2.mjs')
const updaterWorkflow = read('.github/workflows/updater.yml')
const settingsPage = read('src/pages/settings.tsx')
const updateViewer = read('src/components/setting/mods/update-viewer.tsx')
const updateHook = read('src/hooks/use-update.ts')
const advancedSettings = read(
  'src/components/setting/setting-verge-advanced.tsx',
)

const packageVersion = packageJson.version
const cargoVersion = cargoToml.match(/^version = "([^"]+)"/m)?.[1]
const lockVersion = cargoLock.match(
  /\[\[package\]\]\r?\nname = "clash-verge"\r?\nversion = "([^"]+)"/,
)?.[1]

if (
  packageVersion !== tauriConfig.version ||
  packageVersion !== cargoVersion ||
  packageVersion !== lockVersion
) {
  fail(
    `version mismatch: package=${packageVersion}, tauri=${tauriConfig.version}, cargo=${cargoVersion}, lock=${lockVersion}`,
  )
} else {
  pass(`version files agree on ${packageVersion}`)
}

for (const key of ['dns-hijack', 'route-exclude-address']) {
  if (
    !enhance.includes(
      `HFGJ_CONFIG_OWNED_TUN_KEYS: &[&str] = &["dns-hijack", "route-exclude-address"]`,
    )
  ) {
    fail('HFGJ config-owned TUN allowlist is missing or changed')
    break
  }
}
if (
  enhance.includes(
    'HFGJ_CONFIG_OWNED_TUN_KEYS: &[&str] = &["dns-hijack", "route-exclude-address"]',
  )
) {
  pass('dns-hijack and route-exclude-address remain config-owned')
}

if (tun.includes('set_public_dns(') || tun.includes('restore_public_dns(')) {
  fail('TUN enhancement is modifying/restoring macOS system DNS')
} else {
  pass('TUN enhancement leaves macOS system DNS untouched')
}

const forbiddenDns =
  /\b(set_public_dns|unset_public_dns|restore_public_dns|needs_public_dns)\b|set_dns\.sh|unset_dns\.sh/
const dnsOffenders = rustFiles('src-tauri/src').filter((file) =>
  forbiddenDns.test(read(file)),
)
if (dnsOffenders.length > 0) {
  fail(`macOS system DNS code remains in ${dnsOffenders.join(', ')}`)
} else if (!/\bpub async fn sync_public_dns\s*\(\)\s*\{\s*\}/.test(dns)) {
  fail('macOS DNS sync is not a no-op')
} else {
  pass('macOS system DNS is never read or modified by the fork')
}

if (macosConfig.bundle?.macOS?.signingIdentity !== '-') {
  fail('macOS bundle is no longer configured for explicit ad-hoc signing')
} else {
  pass('macOS bundle uses explicit ad-hoc signing')
}

for (const [name, workflow] of [
  ['release', release],
  ['autobuild', autobuild],
  ['dev', devWorkflow],
]) {
  if (
    /APPLE_(CERTIFICATE|CERTIFICATE_PASSWORD|SIGNING_IDENTITY|ID|PASSWORD|TEAM_ID):/.test(
      workflow,
    )
  ) {
    fail(
      `${name} workflow still injects Apple Developer signing/notarization secrets`,
    )
  } else {
    pass(
      `${name} workflow does not inject Apple Developer signing/notarization secrets`,
    )
  }
}

if (/^\s*schedule:\s*$/m.test(autobuild)) {
  fail('upstream scheduled Auto Build has been re-enabled')
} else {
  pass('upstream Auto Build remains manual-only')
}

if (
  !upstreamSync.includes('clash-verge-rev/clash-verge-rev') ||
  !upstreamSync.includes('releases/latest') ||
  !upstreamSync.includes('hfgj-sync-candidate') ||
  !upstreamSync.includes('Build and validate release packages') ||
  !release.includes('--lib proxy_chain_tests')
) {
  fail(
    'HFGJ upstream sync workflow is missing a required stable-release safety gate',
  )
} else {
  pass(
    'HFGJ upstream sync uses stable release discovery and isolated dual-platform validation',
  )
}

for (const [name, workflow] of [
  ['release', release],
  ['upstream-sync', upstreamSync],
  ['hfgj-check', hfgjCheckWorkflow],
  ['hfgj-macos-smoke', hfgjMacosSmoke],
]) {
  if (
    /uses:\s*pnpm\/action-setup@[^\n]+\n(?:[\s\S]{0,200}?\n)?\s*with:\s*\n[\s\S]{0,200}?\n\s*version:\s*['"]?\d/.test(
      workflow,
    )
  ) {
    fail(
      `${name} workflow pins pnpm instead of following package.json packageManager`,
    )
  } else {
    pass(`${name} workflow follows package.json packageManager for pnpm`)
  }
}

const expectedEndpoint =
  'https://github.com/hfgj/clash-verge-rev/releases/download/updater/update.json'
const endpoints = tauriConfig.plugins?.updater?.endpoints ?? []
if (endpoints.length !== 1 || endpoints[0] !== expectedEndpoint) {
  fail(`unexpected updater endpoints: ${JSON.stringify(endpoints)}`)
} else {
  pass('updater endpoint is isolated to hfgj/clash-verge-rev')
}

const expectedPubkey =
  'dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEJBRDREMUIxM0IxQkIwMDgKUldRSXNCczdzZEhVdXF3OWRFbmJMNk00bzNDbFJ4SDZ0amRvOGwzQU1EOHViOVFjTkNNRXUxRWYK'
if (tauriConfig.plugins?.updater?.pubkey !== expectedPubkey) {
  fail('updater public key no longer matches the HFGJ signing key')
} else {
  pass('updater public key matches HFGJ key')
}

if (
  release.includes(
    'https://github.com/clash-verge-rev/clash-verge-rev/releases/download',
  )
) {
  fail('release workflow still contains the upstream release download URL')
} else {
  pass('release download URLs are fork-aware')
}

const upstreamRepoUrl = 'https://github.com/clash-verge-rev/clash-verge-rev'
const hfgjRepoUrl = 'https://github.com/hfgj/clash-verge-rev'
if (
  settingsPage.includes(upstreamRepoUrl) ||
  updateViewer.includes(upstreamRepoUrl)
) {
  fail('runtime UI still links to the upstream CVR repository')
} else if (
  !settingsPage.includes(hfgjRepoUrl) ||
  !updateViewer.includes(`${hfgjRepoUrl}/releases/tag/v`)
) {
  fail('runtime UI is missing the HFGJ repository/release links')
} else {
  pass('runtime GitHub/release links point to hfgj/clash-verge-rev')
}

if (
  !release.includes('workflow_call:') ||
  !release.includes('artifact_run_id:') ||
  !upstreamSync.includes('uses: ./.github/workflows/release.yml') ||
  !patchRelease.includes('uses: ./.github/workflows/release.yml') ||
  !upstreamSync.includes('artifact_run_id: ${{ github.run_id }}') ||
  !patchRelease.includes('artifact_run_id: ${{ github.run_id }}') ||
  upstreamSync.includes('gh workflow run release.yml') ||
  patchRelease.includes('gh workflow run release.yml')
) {
  fail('HFGJ release callers do not reuse the validated packages')
} else {
  pass(
    'upstream and patch releases reuse validated artifacts without a second build',
  )
}

if (
  !releaseHelper.includes('HFGJ_RELEASE_TAG') ||
  !releaseHelper.includes("make_latest: 'false'") ||
  !releaseHelper.includes('verifyArtifacts(') ||
  !prebuild.includes('const pinned = pinnedCoreVersion()')
) {
  fail('HFGJ release identity, integrity, or pinned core guards are missing')
} else {
  pass(
    'release artifacts are checked against their source, version, and pinned core',
  )
}

for (const workflow of [release, updaterWorkflow]) {
  if (
    !workflow.includes(
      'node scripts/updater.mjs\n          node scripts/updater-fixed-webview2.mjs',
    )
  ) {
    fail('normal and Fixed WebView2 updater writes are not serialized')
  }
}

if (
  updaterScript.includes('resolveUpdater().catch(console.error)') ||
  fixedWebviewUpdaterScript.includes('resolveUpdater().catch(console.error)')
) {
  fail('updater script errors can still be swallowed as successful Actions')
} else {
  pass('updater script failures propagate to GitHub Actions')
}

if (
  !advancedSettings.includes('const { checkUpdate } = useUpdate(false)') ||
  advancedSettings.includes('checkUpdateSafe as checkUpdate') ||
  !updateHook.includes('revalidateOnMount: shouldAutoCheck') ||
  !updateHook.includes('enabled: true')
) {
  fail(
    'manual app update checks are not synchronized through the shared update cache',
  )
} else {
  pass(
    'manual app update checks populate the shared update cache used by the update dialog',
  )
}

if (updateViewer.includes('if (!updateInfo?.body) return')) {
  fail('update installation still incorrectly requires non-empty release notes')
} else {
  pass('update installation does not depend on release notes being present')
}

if (!releaseVersion.includes('alpha|beta|rc|hfgj')) {
  fail('release-version.mjs no longer accepts hfgj prerelease identifiers')
} else {
  pass('release-version.mjs accepts HFGJ versions')
}

const hfgjMihomoMarkers = [
  'https://github.com/hfgj/mihomo/releases/download/HFGJ-Stable',
  'https://github.com/hfgj/mihomo/releases/download/HFGJ-Alpha',
]
for (const marker of hfgjMihomoMarkers) {
  if (!prebuild.includes(marker) || !coreUpgrade.includes(marker)) {
    fail(`HFGJ Mihomo source wiring is missing ${marker}`)
  }
}
if (
  hfgjMihomoMarkers.every(
    (marker) => prebuild.includes(marker) && coreUpgrade.includes(marker),
  )
) {
  pass('HFGJ Mihomo release channels are wired into bundling/core-upgrade')
}

if (
  !prebuild.includes("platform === 'darwin'") ||
  !prebuild.includes("'darwin-x64': 'mihomo-darwin-amd64-v1'") ||
  !prebuild.includes("'darwin-arm64': 'mihomo-darwin-arm64'") ||
  !coreUpgrade.includes('cfg!(target_os = "macos")') ||
  !coreUpgrade.includes('"mihomo-darwin-amd64-v1"') ||
  !coreUpgrade.includes('"mihomo-darwin-arm64"')
) {
  fail('macOS stable Mihomo is not isolated to HFGJ Stable')
} else {
  pass(
    'macOS x64/arm64 bundled and upgraded stable Mihomo comes from HFGJ Stable',
  )
}

if (
  !prebuild.includes('const USE_HFGJ_ALPHA_CORE =') ||
  !prebuild.includes(
    "platform === 'win32' && (arch === 'x64' || arch === 'arm64')",
  ) ||
  !coreUpgrade.includes('fn use_hfgj_alpha_core() -> bool') ||
  !coreUpgrade.includes('cfg!(target_os = "windows")')
) {
  fail('HFGJ Alpha source scope changed unexpectedly')
} else {
  pass('HFGJ Alpha remains scoped to Windows x64/arm64')
}

if (process.exitCode) {
  process.exit(process.exitCode)
}
