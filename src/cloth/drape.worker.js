// Works out a skirt off the page: a second or so of numbers would make the picture stand still.
import { work } from './drape.js';
onmessage = ({ data: { id, job } }) => { let out = null, error; try { out = work(job); } catch (e) { error = String(e?.message || e); } postMessage({ id, out, error }, out ? [out.buffer] : []); };
