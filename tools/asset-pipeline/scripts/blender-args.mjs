export function blenderBakeArgs(source, script, output, { importGlb = false } = {}) {
  return [
    '--background',
    '--factory-startup',
    ...(importGlb ? [] : [source]),
    '--python-exit-code',
    '1',
    '--python',
    script,
    '--',
    ...(importGlb ? ['--in', source] : []),
    '--out',
    output,
  ];
}
