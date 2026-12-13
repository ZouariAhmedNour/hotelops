// src/utils/networkPolicy.ts
// « Le compte admin ne fonctionne que dans l'hôtel » = depuis l'IP publique de l'hôtel.
// Vérifié côté serveur : contrairement au GPS, l'IP ne se falsifie pas depuis l'extérieur.
import net from 'net';
import {
  adminAllowedNetworks,
  adminIpRestrictionEnabled,
  adminRestrictedRoles,
  isProduction,
} from '../config/env';

const allowed = new net.BlockList();
let validEntries = 0;

for (const entry of adminAllowedNetworks) {
  const [address, prefix] = entry.split('/');
  const family = net.isIP(address);
  if (!family) {
    console.warn(`[securite] ADMIN_ALLOWED_IPS : valeur ignorée « ${entry} »`);
    continue;
  }
  const type = family === 6 ? 'ipv6' : 'ipv4';
  if (prefix !== undefined) allowed.addSubnet(address, Number(prefix), type);
  else allowed.addAddress(address, type);
  validEntries += 1;
}

if (isProduction && adminIpRestrictionEnabled && validEntries === 0) {
  console.warn('[securite] ADMIN_ALLOWED_IPS vide : le rôle administrateur n’est PAS limité au réseau de l’hôtel.');
}
if (!adminIpRestrictionEnabled) {
  console.warn('[securite] ADMIN_IP_RESTRICTION=off : restriction réseau de l’administrateur désactivée.');
}

/** « ::ffff:1.2.3.4 » (IPv4 vue par un serveur IPv6) => « 1.2.3.4 ». */
export const normalizeIp = (ip?: string) => (ip ?? '').replace(/^::ffff:/i, '');

export function isHotelNetwork(ip?: string): boolean {
  const clean = normalizeIp(ip);
  const family = net.isIP(clean);
  if (!family) return false;
  return allowed.check(clean, family === 6 ? 'ipv6' : 'ipv4');
}

/** Ce rôle est-il bloqué depuis cette adresse ? */
export function isBlockedOutsideHotel(roleCode: string | undefined, ip?: string): boolean {
  if (!adminIpRestrictionEnabled || validEntries === 0) return false;
  if (!roleCode || !adminRestrictedRoles.includes(roleCode)) return false;
  return !isHotelNetwork(ip);
}

export const OUTSIDE_HOTEL_MESSAGE =
  'Ce compte n’est utilisable que depuis le réseau de l’hôtel. Connecte-toi depuis l’hôtel ou contacte le responsable technique.';