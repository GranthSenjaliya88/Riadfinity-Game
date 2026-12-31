# Roadfinity player vehicle

## What changed

The private source GLB and the encryption key are outside this repository at `%USERPROFILE%\.roadfinity\bugatti.glb` and `%USERPROFILE%\.roadfinity\vehicle.key` on the original machine. The GLB backup was verified before removing its public copy. Back up both privately, keeping the key separate from published files. Keep the CGTrader download receipt, terms applicable on the download date and creator correspondence.

- `npm.cmd run pack:vehicle` is an offline maintenance command for an authorized source update. It compresses the original mesh and textures, verifies wheel nodes, stores the scene description and mesh data in a custom container and authenticates and encrypts the package with AES-256-GCM. It writes `server/vehicle.rfv` and checks a round trip. Ordinary builds validate this file without needing the original.
- The public folder and generated static files contain no player model or decryption key. `api/vehicle.js` and `server/vault.js` run on the server. The endpoint accepts same-origin POST requests with the expected headers. It rejects ordinary links, cross-site requests and invalid key inputs. These request checks deter hotlinking and do not authenticate people.
- Each load generates a new browser key pair. The private key is non-exportable. The server decrypts the stored package in memory and encrypts a fresh AES-GCM response. RSA-OAEP with SHA-256 wraps the per-load key for the browser. The master key never goes to the browser. The response is marked private and no-store. This adds a single request before the car is available. There is no per-frame decryption.
- `src/vehicle-resource.js` passes the scene and temporary binary object URL to the existing Three.js loader, releases the URL and clears the temporary plaintext byte array. The rig, in-game controls, garage and camera code continue to use the same car. If the key is wrong or verification fails, no plaintext fallback is served.

## Run and deploy

Use `npm.cmd run dev` or `npm.cmd run preview` locally. The local server reads the private key file unless the process has a `ROADFINITY_MODEL_KEY` override. Use localhost or HTTPS. File previews, unencrypted remote HTTP and static-only deployments cannot run this loader. Use `node --test tests/*.test.js` after building and run the browser checks in [README](README.md).

Deploy the private project root, including `api/`, `server/vehicle.rfv`, `server/vault.js` and `vercel.json`. Vercel needs the same key as a sensitive server-side environment variable named `ROADFINITY_MODEL_KEY` during build and runtime. Use the single Base64 value from the private key file without a newline. Do not use a VITE_ prefix, copy the key into source control, paste it into chat or log it. Provide secrets only to reviewed builds. The project uses the [Vercel function file inclusion setting](https://vercel.com/docs/project-configuration/vercel-json) and keeps the encrypted packet below the [function response limit](https://vercel.com/docs/functions/limitations).

If rotating keys, keep a secure backup of the old key and source, generate a fresh random 32-byte key encoded as Base64 with a secret manager, repack on the authorized machine, and deploy the matching package and secret together. Rebuild, then test a restricted preview from an actual browser. Verify access controls and rate limits at the host, check that no response body or key is logged, and purge or restrict any old deployments, caches, archives and public repository history containing the GLB. Removing the current file cannot revoke earlier copies. Git history has not been rewritten.

## Licensing boundary

The [CGTrader listing](https://www.cgtrader.com/free-3d-models/car/sport-car/bugatti-chiron-super-sports-300) currently displays Royalty Free License (no AI). [Terms](https://www.cgtrader.com/pages/terms-and-conditions) 21A.2–3 address game incorporation and commercially reasonable safeguards. They list encryption as an example. Section 21B.1 restricts machine learning use. Section 20.3 separately addresses third-party rights. Keep the project private pending review of these terms, download provenance, creator authority, car design, logos and promotional use.

Encryption reduces casual downloading and reuse. Roadfinity allows anonymous play. A determined visitor can still obtain rendered geometry or inspect runtime memory on their own device. This design cannot guarantee extraction prevention, commercial clearance, endorsement or legal compliance. For a requirement that model data never reach a player's device, render on a server and stream only video.
