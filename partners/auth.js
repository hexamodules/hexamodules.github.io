// Add an account by adding one row. Never put an email or password here.
// digest = SHA-256(JSON.stringify([email.trim().toLowerCase(), password])).
export const ACCOUNTS = [
  {id: 'dd-01', digest: 'b99089d5771561917c0f41cbd3d1bff58bae062b63c7b1ef0718b5c5d949c51d', company: 'Dream Drive', name: '樋口翔一', partner: 'DD'},
];
const KEY = 'hexa-partner-session';
export async function authenticate(email, password) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([email.trim().toLowerCase(), password])));
  const digest = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  return ACCOUNTS.find(account => account.digest === digest) || null;
}
export function currentAccount() {
  try { return ACCOUNTS.find(account => account.id === sessionStorage.getItem(KEY)) || null; }
  catch { return null; }
}
export function signIn(account) { sessionStorage.setItem(KEY, account.id); }
export function signOut() { sessionStorage.removeItem(KEY); }
