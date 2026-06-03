// vault.js - LM vault local cifrado (WebCrypto)
// Almacenamiento: localStorage["lm:vault:blob"] (JSON base64)
// Clave: se deriva desde passphrase (PBKDF2) y cifra con AES-GCM.
// Esto NO es HSM. Es un MVP para demostrar: datos en el dispositivo, exportable, portable.

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}
function ub64(str) {
  return Uint8Array.from(atob(str), c => c.charCodeAt(0));
}

export async function deriveKey(passphrase, saltBytes) {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: saltBytes, iterations: 210000, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptJSON(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = enc.encode(JSON.stringify(obj));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return { iv: b64(iv), ct: b64(ct) };
}

export async function decryptJSON(key, blob) {
  const iv = ub64(blob.iv);
  const ct = ub64(blob.ct);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
  return JSON.parse(dec.decode(pt));
}

export function getStoredVaultBlob() {
  const raw = localStorage.getItem("lm:vault:blob");
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export function setStoredVaultBlob(blob) {
  localStorage.setItem("lm:vault:blob", JSON.stringify(blob));
}

export function clearVault() {
  localStorage.removeItem("lm:vault:blob");
  localStorage.removeItem("lm:vault:salt");
  localStorage.removeItem("lm:vault:meta");
}

export function getSalt() {
  const s = localStorage.getItem("lm:vault:salt");
  if (s) return ub64(s);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  localStorage.setItem("lm:vault:salt", b64(salt));
  return salt;
}

export function getVaultMeta() {
  const raw = localStorage.getItem("lm:vault:meta");
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}
export function setVaultMeta(meta) {
  localStorage.setItem("lm:vault:meta", JSON.stringify(meta));
}
