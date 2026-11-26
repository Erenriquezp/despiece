export function blenderBakeArgs(source, script, output) {
  return [
    '--background',
    '--factory-startup',
    source,
    '--python-exit-code',
    '1',
    '--python',
    script,
    '--',
    '--out',
    output,
  ];
}
