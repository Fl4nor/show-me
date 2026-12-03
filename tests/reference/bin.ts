import { main } from "./cli.ts";

try {
  await main(Bun.argv.slice(2));
} catch (error) {
  console.error(`showme: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
