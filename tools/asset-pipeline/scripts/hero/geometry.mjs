export function transformPoint(matrix, point, out = point) {
  const [x, y, z] = point;
  for (let axis = 0; axis < 3; axis++) {
    out[axis] = matrix[axis] * x + matrix[axis + 4] * y + matrix[axis + 8] * z + matrix[axis + 12];
  }
  return out;
}

export function sceneRoots(document) {
  const root = document.getRoot();
  return (root.getDefaultScene() ?? root.listScenes()[0])?.listChildren() ?? [];
}

export function triangleCount(primitive) {
  if (primitive.getMode() !== 4) throw new Error('The hero pipeline requires triangle-list geometry.');
  return (primitive.getIndices() ?? primitive.getAttribute('POSITION')).getCount() / 3;
}

export function partMeshes(parts) {
  return parts.flatMap(part =>
    part.meshNodes.map(node => ({
      node,
      mesh: node.getMesh(),
      matrix: part.assembledWorld.get(node),
      root: part.root,
    })),
  );
}
