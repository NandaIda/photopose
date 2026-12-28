// Works out clothes off the page: a second or so of numbers would make the picture stand still.
import { work } from './drape.js';
import { settleAll } from './settle.js';
onmessage = ({ data: { id, job } }) => { let out = null, error; try { out = job.layers ? settleAll(job) : work(job); } catch (e) { error = String(e?.message || e); } postMessage({ id, out, error }, out ? [out].flat().map(x => x.buffer) : []); };
