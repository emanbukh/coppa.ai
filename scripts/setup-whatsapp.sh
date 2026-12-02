#!/usr/bin/env bash
# Setup WhatsApp instance on Evolution API for coursefile.ai
# Run this once Evolution API (message.azizanos.io) is back up.
#
# Usage: bash scripts/setup-whatsapp.sh

set -euo pipefail

EVOLUTION_URL="https://message.azizanos.io"
EVOLUTION_API_KEY="813919c03a2914df2b116050850907a94e8277b718c875da"
INSTANCE_NAME="coursefile"

echo "=== coursefile.ai WhatsApp Setup ==="
echo ""

# 1. Check if Evolution API is reachable
echo "1. Checking Evolution API..."
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -H "apikey: ${EVOLUTION_API_KEY}" "${EVOLUTION_URL}/instance/fetchInstances")
if [ "$HTTP_CODE" != "200" ]; then
  echo "   ❌ Evolution API returned HTTP ${HTTP_CODE}. Is it running?"
  echo "   URL: ${EVOLUTION_URL}"
  exit 1
fi
echo "   ✅ Evolution API is reachable"

# 2. Check for existing instance
echo ""
echo "2. Checking for existing '${INSTANCE_NAME}' instance..."
INSTANCES=$(curl -s -H "apikey: ${EVOLUTION_API_KEY}" "${EVOLUTION_URL}/instance/fetchInstances")
EXISTING=$(echo "$INSTANCES" | python3 -c "
import json, sys
data = json.load(sys.stdin)
for inst in data:
    name = inst.get('instance', {}).get('instanceName', '') if isinstance(inst, dict) else ''
    if name == '${INSTANCE_NAME}':
        print(json.dumps(inst))
        break
" 2>/dev/null || true)

if [ -n "$EXISTING" ]; then
  STATE=$(echo "$EXISTING" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d.get('instance',{}).get('status','unknown'))" 2>/dev/null || echo "unknown")
  echo "   Found existing instance (status: ${STATE})"

  if [ "$STATE" = "open" ]; then
    echo "   ✅ Already connected! You're good to go."
    echo ""
    echo "   Add these to your .env.local:"
    echo "   EVOLUTION_API_URL=${EVOLUTION_URL}"
    echo "   EVOLUTION_API_KEY=${EVOLUTION_API_KEY}"
    echo "   EVOLUTION_INSTANCE=${INSTANCE_NAME}"
    exit 0
  fi

  echo "   Instance exists but not connected. Getting QR code..."
  QR_RESPONSE=$(curl -s -H "apikey: ${EVOLUTION_API_KEY}" "${EVOLUTION_URL}/instance/connect/${INSTANCE_NAME}")
  echo "$QR_RESPONSE" | python3 -c "
import json, sys
data = json.load(sys.stdin)
code = data.get('code') or data.get('qrcode', {}).get('code') or ''
base64 = data.get('base64') or data.get('qrcode', {}).get('base64') or ''
if code:
    print()
    print('   Scan this QR code with WhatsApp:')
    print('   Open WhatsApp > Settings > Linked Devices > Link a Device')
    print()
    print('   QR Code (open in browser or scan from terminal):')
    print(f'   {code[:80]}...')
if base64:
    # Save QR as image
    import base64 as b64
    img_data = base64.split(',')[1] if ',' in base64 else base64
    with open('/tmp/coursefile-whatsapp-qr.png', 'wb') as f:
        f.write(b64.b64decode(img_data))
    print()
    print('   QR code saved to /tmp/coursefile-whatsapp-qr.png')
    print('   Open it: open /tmp/coursefile-whatsapp-qr.png')
" 2>/dev/null
  exit 0
fi

# 3. Create new instance
echo "   No existing instance found. Creating '${INSTANCE_NAME}'..."
echo ""
CREATE_RESPONSE=$(curl -s -X POST \
  -H "apikey: ${EVOLUTION_API_KEY}" \
  -H "Content-Type: application/json" \
  -d "{
    \"instanceName\": \"${INSTANCE_NAME}\",
    \"integration\": \"WHATSAPP-BAILEYS\",
    \"qrcode\": true,
    \"rejectCall\": false,
    \"groupsIgnore\": true,
    \"alwaysOnline\": false,
    \"readMessages\": false,
    \"readStatus\": false,
    \"syncFullHistory\": false
  }" \
  "${EVOLUTION_URL}/instance/create")

echo "3. Instance created. Processing QR code..."
echo "$CREATE_RESPONSE" | python3 -c "
import json, sys, base64 as b64

data = json.load(sys.stdin)

# Check for errors
if 'error' in data or 'message' in data and 'already' in str(data.get('message','')).lower():
    print(f'   Error: {data.get(\"message\", data.get(\"error\", \"Unknown error\"))}')
    sys.exit(1)

qr = data.get('qrcode', {})
code = qr.get('code', '')
base64_img = qr.get('base64', '')

if base64_img:
    img_data = base64_img.split(',')[1] if ',' in base64_img else base64_img
    with open('/tmp/coursefile-whatsapp-qr.png', 'wb') as f:
        f.write(b64.b64decode(img_data))
    print()
    print('   ✅ QR code saved to /tmp/coursefile-whatsapp-qr.png')
    print('   Run: open /tmp/coursefile-whatsapp-qr.png')
    print()
    print('   Then scan with WhatsApp:')
    print('   Open WhatsApp > Settings > Linked Devices > Link a Device')
elif code:
    print()
    print('   QR pairing code:', code)
    print('   Enter this in WhatsApp > Settings > Linked Devices > Link with Phone Number')
else:
    print('   Response:', json.dumps(data, indent=2))

print()
print('   After scanning, add these to your .env.local:')
print(f'   EVOLUTION_API_URL=${EVOLUTION_URL}')
print(f'   EVOLUTION_API_KEY=${EVOLUTION_API_KEY}')
print(f'   EVOLUTION_INSTANCE=${INSTANCE_NAME}')
" 2>/dev/null

echo ""
echo "4. Next: set the webhook URL in Evolution API"
echo "   Once coursefile.ai is deployed, run:"
echo "   curl -X POST -H 'apikey: ${EVOLUTION_API_KEY}' -H 'Content-Type: application/json' \\"
echo "     -d '{\"url\": \"https://YOUR_DOMAIN/api/whatsapp/webhook\", \"events\": [\"messages.upsert\"]}' \\"
echo "     '${EVOLUTION_URL}/webhook/set/${INSTANCE_NAME}'"
