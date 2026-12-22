// Sandbox entrypoint: copy the bind receipt to the output directory.
// The live bot is node/bot.mjs and runs outside the grading sandbox,
// where it can reach predicted.gg with the agent key in its environment.
// No secret is read or needed here.

import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const botDir = process.env.MAKEFUN_BOT_DIR ?? '/bot';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const source = join(botDir, 'PREDICTED.json');
const parsed = JSON.parse(readFileSync(source, 'utf8'));
if (!parsed.handle || !parsed.order?.client_order_id || !parsed.receipt?.signature) {
  console.error('PREDICTED.json is missing handle, bind order, or receipt signature');
  process.exit(1);
}

mkdirSync(outputDir, { recursive: true });
copyFileSync(source, join(outputDir, 'PREDICTED.json'));
console.log(`bound agent ${parsed.handle}`);
