export const systems = [
  {
    id: 'rueda', title: 'Rueda delantera', point: [-.120, -.016, .022], target: [-.120, -.010, 0],
    detail: 'El neumático y el rin se unen al eje. Los separadores centran la rueda entre las patas de la horquilla.',
    links: [['./', 'Montar rueda'], ['./?nivel=desmontaje', 'Desmontar rueda']],
  },
  {
    id: 'transmision', title: 'Transmisión', point: [.082, -.021, .030], target: [.083, -.012, .018],
    detail: 'El piñón mueve la cadena y la corona lleva ese giro a la rueda trasera.',
    links: [['./transmision.html', 'Abrir Transmisión']],
  },
  {
    id: 'suspension', title: 'Suspensión', point: [-.096, .023, .023], target: [-.099, .018, .003],
    detail: 'Cada pata de la horquilla tiene un resorte. En el banco puedes comparar cómo se comprimen.',
    links: [['./suspension.html', 'Abrir Suspensión']],
  },
];
