#!/bin/bash
set -euo pipefail

# ai-usage-bar Notarize セットアップ & リビルドスクリプト
# 使い方: ./scripts/setup-notarize.sh
#
# このスクリプトは以下を自動実行します:
# 1. Developer ID Application 証明書の取得（fastlane経由）
# 2. notarytool キーチェーンプロファイル作成
# 3. アプリのリビルド（Notarize付き）
# 4. GitHub Releases v1.0.0 のアセット差し替え

APPLE_ID="ykcfc016@icloud.com"
TEAM_ID="F6WLVDWAYF"
PROFILE_NAME="notarize"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

echo "========================================="
echo " ai-usage-bar Notarize セットアップ"
echo "========================================="
echo ""

# Step 1: Developer ID Application 証明書の確認/取得
echo "[Step 1/4] Developer ID Application 証明書の確認..."
if security find-identity -v -p codesigning | grep -q "Developer ID Application"; then
    echo "  ✓ Developer ID Application 証明書が見つかりました"
else
    echo "  ✗ Developer ID Application 証明書がありません"
    echo "  → fastlane で取得します（Apple IDパスワードの入力が必要です）"
    echo ""
    fastlane cert create \
        --type "developer_id_application" \
        --username "$APPLE_ID" \
        --team_id "$TEAM_ID"
    echo ""
    echo "  ✓ 証明書を取得しました"
fi
echo ""

# Step 2: notarytool キーチェーンプロファイル作成
echo "[Step 2/4] notarytool キーチェーンプロファイルの確認..."
if xcrun notarytool history --keychain-profile "$PROFILE_NAME" >/dev/null 2>&1; then
    echo "  ✓ プロファイル '$PROFILE_NAME' は設定済みです"
else
    echo "  ✗ プロファイルがありません"
    echo "  → 作成します（Apple IDパスワードとApp-Specific Passwordの入力が必要です）"
    echo ""
    echo "  ※ App-Specific Password は https://appleid.apple.com → サインインとセキュリティ → アプリ用パスワード で生成してください"
    echo ""
    xcrun notarytool store-credentials "$PROFILE_NAME" \
        --apple-id "$APPLE_ID" \
        --team-id "$TEAM_ID"
    echo ""
    echo "  ✓ プロファイルを作成しました"
fi
echo ""

# Step 3: リビルド（Notarize付き）
echo "[Step 3/4] アプリをリビルドします（Notarize付き）..."
echo ""
APPLE_KEYCHAIN_PROFILE="$PROFILE_NAME" pnpm dist:mac:prod
echo ""
echo "  ✓ ビルド完了"
echo ""

# Step 4: GitHub Releases アセット差し替え
echo "[Step 4/4] GitHub Releases v1.0.0 のアセットを差し替えます..."
DMG_FILE=$(find dist -name "*.dmg" -type f | head -1)
ZIP_FILE=$(find dist -name "*.zip" -type f | head -1)

if [ -z "$DMG_FILE" ]; then
    echo "  ✗ DMGファイルが見つかりません"
    exit 1
fi

echo "  DMG: $DMG_FILE"
echo "  ZIP: $ZIP_FILE"
echo ""

# 既存アセット削除
for asset in "AI.Usage.Bar-1.0.0-arm64.dmg" "AI.Usage.Bar-1.0.0-arm64.zip"; do
    gh release delete-asset v1.0.0 "$asset" --yes 2>/dev/null && echo "  削除: $asset" || true
done

# 新アセットアップロード
gh release upload v1.0.0 "$DMG_FILE" --clobber
echo "  アップロード: $DMG_FILE"

if [ -n "$ZIP_FILE" ]; then
    gh release upload v1.0.0 "$ZIP_FILE" --clobber
    echo "  アップロード: $ZIP_FILE"
fi

echo ""
echo "========================================="
echo " 完了！"
echo "========================================="
echo ""
echo "確認方法:"
echo "  1. DMGをダウンロード: gh release download v1.0.0 --repo toukanno/ai-usage-bar"
echo "  2. マウントしてアプリをApplicationsへ"
echo "  3. spctl --assess で ACCEPTED になることを確認"
