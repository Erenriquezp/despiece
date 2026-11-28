export function addTriangle(document, scene, buffer, name, x = 0) {
  const positions = new Float32Array([x, 0, 0, x + 0.01, 0, 0, x, 0.01, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const accessor = array => document.createAccessor().setBuffer(buffer).setType('VEC3').setArray(array);
  const primitive = document
    .createPrimitive()
    .setAttribute('POSITION', accessor(positions))
    .setAttribute('NORMAL', accessor(normals));
  const mesh = document.createMesh().addPrimitive(primitive);
  scene.addChild(document.createNode(name).setMesh(mesh));
  return primitive;
}
