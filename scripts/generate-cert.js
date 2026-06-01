// scripts/generate-cert.js
// -----------------------------------------------------------------------------
// Genera certificados locales para HTTPS en LAN usando node-forge.
//
// Por que se necesita:
// - getUserMedia() y getDisplayMedia() requieren contexto seguro.
// - En localhost el navegador permite camara/microfono.
// - En LAN, al entrar por https://IP_DEL_PC:5173, necesitamos HTTPS.
//
// Este script crea:
// - certs/sfu-dev-ca.crt  -> Autoridad raiz local que se instala en Windows.
// - certs/sfu-dev-ca.key  -> Llave privada de la CA local. NO se comparte.
// - certs/lan.crt         -> Certificado usado por Vite.
// - certs/lan.key         -> Llave usada por Vite.
//
// Uso:
//   npm run cert
//   npm run cert:force   (regenera todo)
// -----------------------------------------------------------------------------

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import forge from 'node-forge';

const force = process.argv.includes('--force');
const root = process.cwd();
const certDir = path.join(root, 'certs');
const caCertPath = path.join(certDir, 'sfu-dev-ca.crt');
const caKeyPath = path.join(certDir, 'sfu-dev-ca.key');
const lanCertPath = path.join(certDir, 'lan.crt');
const lanKeyPath = path.join(certDir, 'lan.key');

function getLanIps() {
  const interfaces = os.networkInterfaces();
  const ips = new Set(['127.0.0.1']);

  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family !== 'IPv4') continue;
      if (entry.internal) continue;
      ips.add(entry.address);
    }
  }

  return [...ips];
}

function pemPrivateKey(key) {
  return forge.pki.privateKeyToPem(key);
}

function pemCert(cert) {
  return forge.pki.certificateToPem(cert);
}

function makeSerialNumber() {
  return `${Date.now()}${Math.floor(Math.random() * 100000)}`;
}

function createCa() {
  console.log('Generando CA local de desarrollo...');
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = makeSerialNumber();
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 5);

  const attrs = [
    { name: 'commonName', value: 'SFU WebRTC Dev Root CA' },
    { name: 'organizationName', value: 'Proyecto academico local' },
    { shortName: 'OU', value: 'Desarrollo' }
  ];

  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    { name: 'basicConstraints', cA: true },
    { name: 'keyUsage', keyCertSign: true, digitalSignature: true, cRLSign: true },
    { name: 'subjectKeyIdentifier' }
  ]);

  cert.sign(keys.privateKey, forge.md.sha256.create());
  return { cert, keys };
}

function loadOrCreateCa() {
  if (!force && fs.existsSync(caCertPath) && fs.existsSync(caKeyPath)) {
    const cert = forge.pki.certificateFromPem(fs.readFileSync(caCertPath, 'utf8'));
    const privateKey = forge.pki.privateKeyFromPem(fs.readFileSync(caKeyPath, 'utf8'));
    return { cert, keys: { privateKey } };
  }

  return createCa();
}

function createServerCertificate(caCert, caPrivateKey, ips) {
  console.log('Generando certificado HTTPS para Vite...');
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = makeSerialNumber();
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 2);

  cert.setSubject([
    { name: 'commonName', value: 'localhost' },
    { name: 'organizationName', value: 'Proyecto academico local' }
  ]);

  cert.setIssuer(caCert.subject.attributes);

  const altNames = [
    { type: 2, value: 'localhost' },
    ...ips.map((ip) => ({ type: 7, ip }))
  ];

  cert.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
    { name: 'extKeyUsage', serverAuth: true },
    { name: 'subjectAltName', altNames }
  ]);

  cert.sign(caPrivateKey, forge.md.sha256.create());
  return { cert, keys };
}

fs.mkdirSync(certDir, { recursive: true });

const ips = getLanIps();
const ca = loadOrCreateCa();
const server = createServerCertificate(ca.cert, ca.keys.privateKey, ips);

fs.writeFileSync(caCertPath, pemCert(ca.cert));
fs.writeFileSync(caKeyPath, pemPrivateKey(ca.keys.privateKey));
fs.writeFileSync(lanCertPath, pemCert(server.cert));
fs.writeFileSync(lanKeyPath, pemPrivateKey(server.keys.privateKey));

console.log('\nCertificados generados correctamente:\n');
console.log(`- ${caCertPath}`);
console.log(`- ${lanCertPath}`);
console.log(`- ${lanKeyPath}`);
console.log('\nIPs incluidas en el certificado HTTPS:');
for (const ip of ips) console.log(`- ${ip}`);
console.log('\nInstala certs\\sfu-dev-ca.crt en "Entidades de certificacion raiz de confianza".');
console.log('Puedes usar: powershell -ExecutionPolicy Bypass -File scripts\\install-ca-current-user.ps1\n');
