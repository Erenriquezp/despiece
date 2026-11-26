export const systems = [
  {
    id: 'rueda',
    title: 'Rueda delantera',
    point: [-0.12, -0.016, 0.022],
    target: [-0.12, -0.01, 0],
    detail: 'El neumático y el rin se unen al eje. Los separadores centran la rueda entre las patas de la horquilla.',
    links: [
      ['./', 'Montar rueda'],
      ['./?nivel=desmontaje', 'Desmontar rueda'],
    ],
  },
  {
    id: 'transmision',
    title: 'Transmisión',
    point: [0.082, -0.021, 0.03],
    target: [0.083, -0.012, 0.018],
    detail: 'El piñón mueve la cadena y la corona lleva ese giro a la rueda trasera.',
    links: [['./transmision.html', 'Abrir Transmisión']],
  },
  {
    id: 'suspension',
    title: 'Suspensión',
    point: [-0.096, 0.023, 0.023],
    target: [-0.099, 0.018, 0.003],
    detail: 'Cada pata de la horquilla tiene un resorte. En el banco puedes comparar cómo se comprimen.',
    links: [['./suspension.html', 'Abrir Suspensión']],
  },
];
