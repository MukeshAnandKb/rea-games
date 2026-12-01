import { createState, step, snapshot } from "./mines.mjs";

const c = JSON.parse(Buffer.concat(await Array.fromAsync(process.stdin)).toString("utf8"));

let used = 0;
const rng = () => {
  if (used >= c.tape.length) {
    throw new Error("asked for more random numbers than the original used");
  }
  return c.tape[used++];
};

const state = createState();
const trace = [snapshot(state)];
for (const inp of c.inputs) {
  step(state, inp, rng);
  trace.push(snapshot(state));
}

process.stdout.write(JSON.stringify({ trace, tapeUsed: used }));