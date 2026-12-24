/**
 * Must be imported before 'webtorrent'.
 *
 * Peers are reached over BitTorrent's encrypted handshake (MSE), which starts with a Diffie-Hellman
 * key exchange. bittorrent-protocol builds a new DiffieHellman object for every connection, and Node
 * checks the group's 768-bit prime each time: ~90 ms of CPU on the main thread per peer. A film
 * tries hundreds of peers, so the server froze for seconds at a time (requests to it took 5-12 s)
 * and video stalled while data was there.
 *
 * Here every connection shares one DiffieHellman object (the prime is checked once), with its own
 * random 160-bit private key set just before each use. Those calls are synchronous, so connections
 * can't interleave. Same keys and secrets as before (MSE spec: private keys of 128-180 bits),
 * about 0.5 ms per connection.
 */
import crypto from 'node:crypto';

const DH_PRIME = 'ffffffffffffffffc90fdaa22168c234c4c6628b80dc1cd129024e088a67cc74020bbea63b139b22514a08798e3404ddef9519b3cd3a431b302b0a6df25f14374fe1356d6d51c245e485b576625e7ec6f44c42e9a63a36210000000000090563';

try {
  // the package only exports its ESM entry, so resolve that and take mse.js beside it
  const mseUrl = new URL('./mse.js', import.meta.resolve('bittorrent-protocol')).href;
  const { MessageStreamEncryptor } = (await import(mseUrl)) as { MessageStreamEncryptor?: { prototype: object } };
  if (MessageStreamEncryptor) {
    let shared: crypto.DiffieHellman | null = null;
    Object.defineProperty(MessageStreamEncryptor.prototype, 'dh', {
      configurable: true,
      get(this: { _dh?: unknown }) {
        if (!this._dh) {
          shared ??= crypto.createDiffieHellman(DH_PRIME, 'hex', 2);
          const dh = shared;
          const priv = crypto.randomBytes(20);
          this._dh = {
            generateKeys: () => { dh.setPrivateKey(priv); return dh.generateKeys(); },
            computeSecret: (other: NodeJS.ArrayBufferView) => { dh.setPrivateKey(priv); return dh.computeSecret(other); },
          };
        }
        return this._dh;
      },
    });
  }
} catch (e) {
  console.error('[torrent] fast handshake not installed:', (e as Error).message);
}
