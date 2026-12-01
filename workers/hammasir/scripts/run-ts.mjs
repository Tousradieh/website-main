import { build } from 'esbuild';
const result = await build({
  entryPoints: [process.argv[2]],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
try {
  await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
