// Multilistas: comparar una lista del panel con la sesión. El servidor puede venir por http o https (loginAll prueba los
// dos), con o sin «/» al final.
const srv = (b: string) => b.replace(/^[a-z]+:\/\//i, '').replace(/\/+$/, '').toLowerCase();
export const sameServer = (a: string, b: string) => srv(a) === srv(b);
export function sameLine(a: { user: string; pass: string; base: string }, b: { user: string; pass: string; base: string } | null): boolean {
  return !!b && a.user === b.user && a.pass === b.pass && sameServer(a.base, b.base);
}
