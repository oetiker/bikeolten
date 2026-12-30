/** The golden bike of whoever has found every golden fir: once won it stays, also when the finds are put back. The show around it is in src/finale.ts. */
import { matter } from './matter';

const STORE = 'velo-olten-gold';
let own = false; try { own = localStorage.getItem(STORE) !== null; } catch { /* private mode: nothing is kept */ }
matter.gold.value = own ? 1 : 0;
export const golden = () => own;
/** From now on. What the eye sees is `matter.gold`, which the show turns up at its end. */
export function win() { own = true; try { localStorage.setItem(STORE, '1'); } catch { /* private mode: golden for this visit */ } }
