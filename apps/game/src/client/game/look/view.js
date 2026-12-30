import { T } from "../engine/boot.js";
import { U } from "./state.js";

/* ---------- where the picture is taken from, for every shader of the look: the eye, and what each pixel looks at ---------- */
const X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3();
export function cameraUniforms(c, w, h) {
  const t = 1 / c.projectionMatrix.elements[5]; c.matrixWorld.extractBasis(X, Y, Z);
  U.lkO.value.setFromMatrixPosition(c.matrixWorld); U.lkX.value.copy(X).multiplyScalar(1 / c.projectionMatrix.elements[0]); U.lkY.value.copy(Y).multiplyScalar(t); U.lkZ.value.copy(Z).negate(); U.lkRes.value.set(w, h);
}
