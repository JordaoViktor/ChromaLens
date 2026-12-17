# Phone testing over local HTTPS

Browser camera access (`getUserMedia`) requires a secure context. `http://localhost` works on the
computer itself, but a phone opening `http://192.168.x.x` usually does not qualify. For LAN testing,
serve the app over a locally trusted HTTPS certificate. Never disable browser security or expose
development services publicly.

The example uses [mkcert](https://github.com/FiloSottile/mkcert) for a local CA and
[Caddy](https://caddyserver.com/) as a TLS reverse proxy. Keep certificates and CA private keys out
of git.

## 1. Create a trusted local certificate

On the development computer:

```bash
# Install mkcert and Caddy with your package manager first, then:
mkcert -install

# Replace with the computer's current LAN IP and optional hostname
mkcert -cert-file local-certs/chromalens.pem \
       -key-file local-certs/chromalens-key.pem \
       192.168.1.50 chromalens.local
```

Add `local-certs/` (and `*.pem`, `*.key`) to `.gitignore`; never commit the key. The SAN must match
the address the phone visits, and the IP must be reachable on the same trusted network.

## 2. Install the mkcert local CA on the phone

Find the CA path on the computer:

```bash
mkcert -CAROOT
# e.g. /Users/you/Library/Application Support/mkcert/rootCA.pem
```

- **iOS (Safari):** AirDrop or serve `rootCA.pem` to the phone, install the profile, then go to
  Settings → General → About → Certificate Trust Settings and enable full trust for the mkcert
  root. Without that full-trust toggle, Safari rejects the certificate.
- **Android (Chrome):** Transfer `rootCA.pem` and install it as a CA certificate under
  Settings → Security → Encryption & credentials → Install a certificate → CA certificate. Use a
  non-screen-lock device profile if required by the OS.

## 3. Run the proxy

Start the API and web app locally (for example `API_ORIGIN=http://127.0.0.1:8000 pnpm dev`), then
create a `Caddyfile`:

```caddyfile
192.168.1.50 {
    tls local-certs/chromalens.pem local-certs/chromalens-key.pem
    reverse_proxy 127.0.0.1:3000
}
```

Run `caddy run --config Caddyfile`. Caddy forwards everything, including `/api/...`, to Next.js,
which keeps API requests same-origin. Open `https://192.168.1.50` on the phone, tap **Enable
camera**, and verify the rear camera is selected.

If the browser shows a certificate warning, confirm the SAN matches the IP and that the CA is
installed and fully trusted on the phone.

Once loaded over the trusted HTTPS address, ChromaLens is installable as a PWA: use Safari's
Share → Add to Home Screen (or Chrome's Install app). The service worker caches only the app
shell and static assets; camera samples still go to your local API and are never cached.

## 4. Testing on your computer

`http://localhost:3000` is already a secure context, so no certificate is needed locally.

## 5. Remove the test CA when finished

- Remove the profile/CA certificate from the phone settings.
- Run `mkcert -uninstall` on the computer to remove the mkcert root CA from the system trust store.
- Delete `local-certs/` and the proxy configuration.
