// Isolated recorder provenance fixture; no geometry, real slicer or printer qualification.
import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { parseDepositedSegments, depositionAtMaterialHeight, distanceToSegment } from '../prototypes/toolpath-deposition';
import { zipSync, strToU8 } from 'fflate';
const repository = resolve(import.meta.dir, '..');
const directory = await mkdtemp(join(tmpdir(), 'cyd-recorder-freshness-'));
const evidenceDirectory = join(directory, 'evidence');
await mkdir(evidenceDirectory);
const hashBytes = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const hash = async (path: string) => hashBytes(await Bun.file(path).bytes());
const json = async (path: string, value: unknown) => { await mkdir(resolve(path, '..'), { recursive: true }); await writeFile(path, JSON.stringify(value, null, 2)); };
const sourceSha256: Record<string, string> = { 'package.json': await hash(join(repository, 'package.json')) };
const extraSource = 'test/solid-fixture.ts';
await mkdir(join(evidenceDirectory, 'source'), { recursive: true });
await writeFile(join(evidenceDirectory, 'source/package.json'), await readFile(join(repository, 'package.json')));
const historical = await Bun.file(join(repository, 'prototypes/fixtures/shared-wall-original-hook-failures.json')).json();
const points = [...historical.failures, ...historical.failures.filter((point: any) => point.fit === 0)
  .map((point: any) => ({ ...point, fit: .3 }))];
const source = { kind: 'shared-divider', boundaryIndex: 0, tierIndex: 0, section: 0 };
const labels = ['initial_layer_line_width = 0.5', 'outer_wall_line_width = 0.5', 'inner_wall_line_width = 0.5',
  'sparse_infill_line_width = 0.5', 'internal_solid_infill_line_width = 0.5', 'elefant_foot_compensation = 0.15'];
const version = '02.08.02.61';
const application = join(directory, 'fixture-consumer/Contents');
const binary = join(application, 'MacOS/BambuStudio');
const presetRoot = join(application, 'Resources/profiles/BBL');
await mkdir(resolve(binary, '..'), { recursive: true });
await writeFile(binary, 'Synthetic recorder fixture consumer; this file is hashed, never executed.\n');
await writeFile(join(application, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>`);
const vendor: any = { version, machine_list: [], process_list: [], filament_list: [] };
for (const kind of ['machine', 'process', 'filament']) {
  const name = `${kind}-fixture`, sub_path = `${kind}/fixture.json`;
  vendor[`${kind}_list`].push({ name, sub_path });
  await json(join(presetRoot, sub_path), { name, version });
}
await json(`${presetRoot}.json`, vendor);
const logs: Record<string, string> = {};
const jobs = ['production-coupons', 'production-axis-supplement', 'production-pair-240', 'production-cascade-triple-640'];
let targetGcode = '', targetReport = '', targetStroke = '';
for (const [jobIndex, name] of jobs.entries()) {
  const sliced = join(directory, name);
  await mkdir(sliced);
  const selected = jobIndex === 0 ? points : [points[0]];
  const samples = selected.map((point: any, index: number) => {
    const unturned = point.orientation90 ? [point.localPoint[1], -point.localPoint[0], point.localPoint[2]] : point.localPoint;
    const oldPin = [-65, 65].find(position => Math.abs(unturned[0] + position) < 12)!;
    return { name: `${name}-sample-${index}`, source: JSON.stringify(source), productionSource: source,
      fit: point.fit, turned: point.orientation90, qty: 1, probes: [{ label: point.label, point: point.localPoint,
        featureFrame: { offsetX: unturned[0] + oldPin, heightAboveWall: unturned[1] - 96, materialHeight: unturned[2] } }] };
  });
  const placements = samples.map((sample: any, plate: number) => ({ name: sample.name, part: sample.name,
    geometry: plate, plate, rotation90: false, translation: [120, 120, 0], bbox: [119, 119, 0, 121, 121, 1] }));
  const artifactSha256: Record<string, string> = {}, measurements: any[] = [];
  for (const [index, sample] of samples.entries()) {
    const point = sample.probes[0].point.map((value: number, axis: number) => value + placements[index].translation[axis]);
    const stroke = `G1 X${point[0] + .05} Y${point[1]} E0.1`;
    const contents = [`; BambuStudio ${version}`, ...labels.map(label => `; ${label}`),
      '; Z_HEIGHT: 0.2', '; LAYER_HEIGHT: 0.2', 'G90', 'M83', '; FEATURE: Outer wall',
      `G0 X${point[0] - .05} Y${point[1]} Z0.2`, stroke].join('\n');
    const path = join(sliced, `plate_${index + 1}.gcode`);
    await writeFile(path, contents);
    artifactSha256[path] = await hash(path);
    const deposited = depositionAtMaterialHeight(parseDepositedSegments(contents, path), .1);
    const nearest = Math.min(...deposited.map(segment => distanceToSegment(point.slice(0, 2), segment)));
    measurements.push({ part: sample.name, source: sample.source, fit: sample.fit, orientation90: sample.turned,
      label: sample.probes[0].label, localPoint: sample.probes[0].point, plate: index + 1,
      printerPoint: point, nearestCenterline: nearest });
    if (jobIndex === 0 && index === 0) { targetGcode = path; targetStroke = stroke; }
  }
  const project = join(evidenceDirectory, `${name}.3mf`);
  // A retained synthetic archive, not a generated production mechanism.
  const bytes = zipSync({ '3D/3dmodel.model': strToU8('<model unit="millimeter"/>') });
  await writeFile(project, bytes);
  const requiredFeatures = jobIndex === 0 ? ['divider upper pin hook'] : [];
  const jobSources = jobIndex === 0 ? sourceSha256 : { ...sourceSha256, [extraSource]: await hash(join(repository, extraSource)) };
  await mkdir(join(evidenceDirectory, 'source/test'), { recursive: true });
  await writeFile(join(evidenceDirectory, 'source', extraSource), await readFile(join(repository, extraSource)));
  await json(join(evidenceDirectory, `${name}.json`), { project, projectSha256: await hash(project), sourceSha256: jobSources,
    samples, placements, requiredFeatures, purpose: 'Recorder fixture; no production geometry qualification',
    productionManifest: [samples.map((sample: any) => ({ name: sample.name, role: 'lane', source, qty: 1 }))] });
  await json(join(sliced, 'result.json'), { return_code: 0 });
  await json(join(sliced, 'execution.json'), { exitCode: 0, signalCode: null });
  await writeFile(join(sliced, 'input.3mf'), bytes);
  await json(join(sliced, 'input.json'), { path: project, sha256: await hash(project), app: application, presets: presetRoot });
  await json(join(sliced, 'command.json'), [binary]);
  for (const [kind, filename] of [['machine', 'machine.json'], ['process', 'process.json'], ['filament', 'filament-1.json']])
    await json(join(sliced, filename), { name: `${kind}-fixture` });
  await writeFile(join(sliced, 'stdout.log'), 'Synthetic clean consumer output\n');
  await writeFile(join(sliced, 'stderr.log'), '');
  const plateReports = samples.map((_: unknown, index: number) => ({ plate: index + 1, time: '1s', grams: 1 }));
  await json(join(sliced, 'report.json'), plateReports);
  for (const filename of ['input.3mf', 'input.json', 'command.json', 'execution.json', 'result.json', 'report.json', 'stdout.log', 'stderr.log', 'machine.json', 'process.json', 'filament-1.json']) artifactSha256[join(sliced, filename)] = await hash(join(sliced, filename));
  const report = { evidence: join(evidenceDirectory, `${name}.json`), sourceSha256: jobSources, sliced, failures: [], measurements, projectSha256: await hash(project), slicer: version, artifactSha256,
    serializedInspection: { copies: placements.length, plates: placements.length }, couponPointsWithBothOrientations: samples.length / 2,
    plateReports };
  const reportPath = join(evidenceDirectory, `${name}-toolpaths.json`);
  await json(reportPath, report);
  if (jobIndex === 0) targetReport = reportPath;
  logs[name] = join(sliced, 'stdout.log');
}
const logManifest = join(directory, 'log-paths.json');
await json(logManifest, logs);
async function runRecorder(label: string) {
  const output = join(evidenceDirectory, `${label}.json`);
  const child = Bun.spawn([process.execPath, join(repository, 'record-shared-wall-qualification.ts'), evidenceDirectory, logManifest, output],
    { cwd: repository, stdout: 'pipe', stderr: 'pipe' });
  const [exitCode, standardOutput, standardError] = await Promise.all([child.exited,
    new Response(child.stdout).text(), new Response(child.stderr).text()]);
  await json(join(directory, `${label}-execution.json`), { exitCode, standardOutput, standardError, output });
  return { exitCode, output, standardOutput, standardError, state: await Bun.file(output).exists() ? (await Bun.file(output).json()).state : null };
}

let sequence = 0;
async function rejectsMutation(path: string, mutate: (bytes: Buffer) => string | Uint8Array, context: string) {
  const original = await readFile(path);
  try {
    await writeFile(path, mutate(original));
    const result = await runRecorder(`rejected-${sequence++}`);
    expect(result.exitCode).not.toBe(0);
    expect(result.standardError).toContain(context);
    expect(await Bun.file(result.output).exists()).toBe(false);
  } finally { await writeFile(path, original); }
}
const couponReportPath = join(evidenceDirectory, 'production-coupons-toolpaths.json');

test.skipIf(process.platform !== 'darwin')('complete unchanged recorder evidence produces a new qualification record', async () => {
  const result = await runRecorder('valid');
  expect(result.exitCode).toBe(0);
  expect(result.state).toContain('qualification passed');
  const report = await Bun.file(result.output).json();
  expect(report.jobs).toHaveLength(4);
  expect(report.failedProbes).toBe(0);
});

test('a checked deposited move changed to travel cannot reuse old measurements', async () => {
  await rejectsMutation(targetGcode, bytes => bytes.toString().replace(targetStroke, targetStroke.replace('E0.1', 'E0')), 'production-coupons: checked artifact bytes changed');
});
for (const name of jobs) {
  test(`actual project bytes are frozen for ${name}`, async () => {
    await rejectsMutation(join(evidenceDirectory, `${name}.3mf`), bytes => Buffer.concat([bytes, Buffer.from('changed project')]), `${name}: checked project identity or bytes changed`);
  });
}
for (const filename of ['machine.json', 'process.json', 'filament-1.json', 'input.3mf', 'result.json', 'execution.json', 'stdout.log', 'stderr.log', 'command.json']) {
  test(`changed retained ${filename} cannot use old checker measurements`, async () => {
    await rejectsMutation(join(directory, 'production-pair-240', filename), bytes => `${bytes.toString()}\n `, 'production-pair-240: checked artifact bytes changed');
  });
}

test('a report associated with another job is rejected even if project bytes match', async () => {
  await rejectsMutation(couponReportPath, bytes => JSON.stringify({ ...JSON.parse(bytes.toString()), evidence: join(evidenceDirectory, 'production-pair-240.json') }), 'production-coupons: checker report belongs to different generation evidence');
});
for (const field of ['artifactSha256', 'sourceSha256']) {
  test(`missing ${field} cannot become a strict pass`, async () => {
    await rejectsMutation(couponReportPath, bytes => { const report = JSON.parse(bytes.toString()); delete report[field]; return JSON.stringify(report); }, `production-coupons: missing or empty checker ${field === 'artifactSha256' ? 'artifact' : 'source'} manifest`);
  });
  test(`empty ${field} cannot become a strict pass`, async () => {
    await rejectsMutation(couponReportPath, bytes => JSON.stringify({ ...JSON.parse(bytes.toString()), [field]: {} }), `production-coupons: missing or empty checker ${field === 'artifactSha256' ? 'artifact' : 'source'} manifest`);
  });
}

test('an omitted G-code artifact hash cannot become a strict pass', async () => {
  await rejectsMutation(couponReportPath, bytes => { const report = JSON.parse(bytes.toString()); delete report.artifactSha256[targetGcode]; return JSON.stringify(report); }, 'production-coupons: checker artifact manifest does not match the required job artifacts');
});

test('noncoupon archived sources are verified instead of only the initial coupon manifest', async () => {
  await rejectsMutation(join(evidenceDirectory, 'source', extraSource), bytes => `${bytes.toString()}\nchanged archive`, 'production-axis-supplement: current/archived source differs from frozen generation');
});

test('checker source manifest must match its generation evidence for every job', async () => {
  const path = join(evidenceDirectory, 'production-cascade-triple-640-toolpaths.json');
  await rejectsMutation(path, bytes => { const report = JSON.parse(bytes.toString()); report.sourceSha256[extraSource] = 'f'.repeat(64); return JSON.stringify(report); }, 'production-cascade-triple-640: checker/generation source manifests disagree');
});

test('retained input identity must match the associated project even with freshly recorded input hash', async () => {
  const inputPath = join(directory, 'production-pair-240/input.json');
  const reportPath = join(evidenceDirectory, 'production-pair-240-toolpaths.json');
  const inputBytes = await readFile(inputPath), reportBytes = await readFile(reportPath);
  try {
    await writeFile(inputPath, JSON.stringify({ ...JSON.parse(inputBytes.toString()), sha256: 'f'.repeat(64) }));
    const report = JSON.parse(reportBytes.toString()); report.artifactSha256[inputPath] = await hash(inputPath);
    await writeFile(reportPath, JSON.stringify(report));
    const result = await runRecorder(`identity-${sequence++}`);
    expect(result.exitCode).not.toBe(0); expect(result.standardError).toContain('production-pair-240: retained slicer input does not match the checked project');
    expect(await Bun.file(result.output).exists()).toBe(false);
  } finally { await writeFile(inputPath, inputBytes); await writeFile(reportPath, reportBytes); }
});

test.skipIf(process.platform !== 'darwin')('concurrent recorders publish one complete record without replacing it', async () => {
  const results = await Promise.all([runRecorder('concurrent'), runRecorder('concurrent')]);
  expect(results.map(result => result.exitCode).sort()).toEqual([0, 1]);
  const output = await readFile(results[0].output);
  const record = JSON.parse(output.toString());
  expect(record.jobs).toHaveLength(4);
  const repeated = await runRecorder('concurrent');
  expect(repeated.exitCode).not.toBe(0);
  expect(await readFile(repeated.output)).toEqual(output);
});

for (const filename of ['machine.json', 'process.json', 'filament-1.json', 'input.json']) {
  test(`freshly hashed ${filename} must still agree with the other qualification jobs`, async () => {
    const path = join(directory, 'production-pair-240', filename);
    const reportPath = join(evidenceDirectory, 'production-pair-240-toolpaths.json');
    const original = await readFile(path), originalReport = await readFile(reportPath);
    try {
      const value = JSON.parse(original.toString());
      if (filename === 'input.json') value.presets += '-different';
      else value.changed_setting = true;
      await writeFile(path, JSON.stringify(value));
      const report = JSON.parse(originalReport.toString()); report.artifactSha256[path] = await hash(path);
      await writeFile(reportPath, JSON.stringify(report));
      const result = await runRecorder(`different-settings-${sequence++}`);
      expect(result.exitCode).not.toBe(0); expect(result.standardError).toContain('production-pair-240: consumer or flattened print settings differ between qualification jobs');
      expect(await Bun.file(result.output).exists()).toBe(false);
    } finally { await writeFile(path, original); await writeFile(reportPath, originalReport); }
  });
}

test.skipIf(process.platform !== 'darwin')('relative checker artifact paths resolve against the recorder working directory', async () => {
  const original = await readFile(couponReportPath);
  try {
    const report = JSON.parse(original.toString());
    report.artifactSha256 = Object.fromEntries(Object.entries(report.artifactSha256).map(([path, digest]) => [relative(repository, path), digest]));
    await writeFile(couponReportPath, JSON.stringify(report));
    const result = await runRecorder(`relative-${sequence++}`);
    expect(result.exitCode).toBe(0);
  } finally { await writeFile(couponReportPath, original); }
});
