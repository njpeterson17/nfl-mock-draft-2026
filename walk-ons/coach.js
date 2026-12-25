// Film study. Each worker owns a private copy of the engine, plays the drawn
// play a few hundred times, learns from it, and reports back.
import { Engine } from './engine.js';

let e;
onmessage = async ({ data: m }) => {
  try {
    if (m.cmd === 'start') {
      e = await Engine.start(m.wasm);
      e.w.seed(m.seed);
      const off = e.team(m.off), def = e.team(m.def);
      if (m.weights) e.defenders(def, m.weights);
      e.setPlay(m.spots, m.routes, m.d2g);
      e.w.study_start(off, def, m.groups, m.lr, m.seed);
      e.off = off; e.def = def;
      postMessage({ cmd: 'ready' });
    } else if (m.cmd === 'round') {
      const n = e.w.size_of_net(2), p = e.sp ??= e.w.alloc(n * 4);
      if (m.weights) { new Float32Array(e.w.memory.buffer, p, n).set(m.weights); e.w.study_defenders(p, 1); }
      e.w.study_round();
      e.w.study_defenders(p, 0);
      const weights = new Float32Array(e.w.memory.buffer, p, n).slice();
      postMessage({ cmd: 'round', weights, tally: e.tally() }, [weights.buffer]);
    } else if (m.cmd === 'test') {
      if (m.weights) e.defenders(e.def, m.weights);
      e.w.reps(e.off, e.def, m.n, m.temp);
      postMessage({ cmd: 'test', tally: e.tally() });
    }
  } catch (x) { postMessage({ cmd: 'error', message: String(x?.message ?? x) }); }
};
