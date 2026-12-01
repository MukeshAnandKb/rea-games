// Runner protocol: a case on stdin, { trace, tapeUsed } on stdout.
// The case brings two tapes: `tape`, the random numbers the original drew, and `shapes`, the boundary layout its
// solver returned for each question (see GAME.md, "Randomness (the tape order)"). Each recorded layout is checked
// against this port's own rules before it is used; one that does not fit shows up in the trace as a note on the
// question.
import { createState, step, snapshot } from "./cruel.mjs";
import { recordedLayouts } from "./solver.mjs";

const c = JSON.parse(Buffer.concat(await Array.fromAsync(process.stdin)).toString("utf8"));
let used = 0;
const rng = () => { if (used >= c.tape.length) throw new Error("port asked for more random numbers than the original used"); return c.tape[used++]; };
const s = createState();
const env = { rng, layout: recordedLayouts(c.shapes, () => s.labels).layout };
const trace = [snapshot(s)];
for (const inp of c.inputs) {
  step(s, inp, env);
  trace.push(snapshot(s));
}
process.stdout.write(JSON.stringify({ trace, tapeUsed: used }));
