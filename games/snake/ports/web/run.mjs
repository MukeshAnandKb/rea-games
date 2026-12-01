// Runner protocol: a case on stdin, the port's trace on stdout.
import { Snake } from "./snake.mjs";

const c = JSON.parse(Buffer.concat(await Array.fromAsync(process.stdin)).toString("utf8"));
let used = 0;
const rng = () => { if (used >= c.tape.length) throw new Error("port asked for more random numbers than the original used"); return c.tape[used++]; };
const g = new Snake({ rng, viewport: c.viewport, clock0: c.clock0 });
const trace = [g.snapshot()];
for (const i of c.inputs) {
  g.step(i);
  trace.push(g.snapshot());
}
process.stdout.write(JSON.stringify({ trace, tapeUsed: used }));
