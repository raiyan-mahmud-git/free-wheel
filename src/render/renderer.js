import { DEG, clamp, lerp, Mat4 } from '../core/math.js';
import { sampleHeight } from '../world/terrain.js';
import { LANDMARKS } from '../world/landmarks.js';
import { CHUNK_SIZE, chunks } from '../world/chunks.js';
import { createProgram } from './gl.js';
import { skyVS, skyFS } from './shaders/sky.js';
import { terrainVS, terrainFS } from './shaders/terrain.js';
import { waterVS, waterFS } from './shaders/water.js';
import { instVS, instFS } from './shaders/instanced.js';
import { bikeVS, bikeFS } from './shaders/bike.js';
import { beamVS, beamFS } from './shaders/beam.js';
import { createPropResources } from './props.js';
import { createBikeResources } from './bike.js';
import { getAtmosphere } from './atmosphere.js';

export function createRenderer(gl, canvas, state) {
  const progSky = createProgram(gl, skyVS, skyFS);
  const progTerrain = createProgram(gl, terrainVS, terrainFS);
  const progWater = createProgram(gl, waterVS, waterFS);
  const progInst = createProgram(gl, instVS, instFS);
  const progBike = createProgram(gl, bikeVS, bikeFS);
  const progBeam = createProgram(gl, beamVS, beamFS);

  const { skyVAO, beamMesh, PROP_MESH, INST_BUFS } = createPropResources(gl);
  const {
    bikeFrameMesh,
    bikeLeversMesh,
    bikeForkLowerMesh,
    bikeWheelMesh,
    gpsScreenMesh,
    gpsTex,
    updateGpsScreen,
  } = createBikeResources(gl, () => state.yaw);

  // Reusable instance scratch buffers for zero-GC rendering
  const scratchPos = new Float32Array(2500 * 4);
  const scratchRot = new Float32Array(2500 * 2);
  const scratchTint = new Float32Array(2500 * 3);

  function drawInstancedBatch(type, list, atm, vp, camPos, lightPos, lightDir, tSec) {
    if (!list.length) return;
    const count = Math.min(list.length, 2500);
    for (let i = 0; i < count; i++) {
      const it = list[i];
      scratchPos[i*4]   = it.x;
      scratchPos[i*4+1] = it.y;
      scratchPos[i*4+2] = it.z;
      scratchPos[i*4+3] = it.s;
      scratchRot[i*2]   = it.yaw;
      scratchRot[i*2+1] = it.sway;
      scratchTint[i*3]   = it.tint[0];
      scratchTint[i*3+1] = it.tint[1];
      scratchTint[i*3+2] = it.tint[2];
    }
    const mesh = PROP_MESH[type];
    const bufs = INST_BUFS[type];
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, scratchPos.subarray(0, count * 4), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.rotBuf);
    gl.bufferData(gl.ARRAY_BUFFER, scratchRot.subarray(0, count * 2), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.tintBuf);
    gl.bufferData(gl.ARRAY_BUFFER, scratchTint.subarray(0, count * 3), gl.DYNAMIC_DRAW);

    gl.bindVertexArray(mesh.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0, count);
  }

  const projMat = Mat4.create();
  const viewMat = Mat4.create();
  const viewRotMat = Mat4.create();
  const vpMat = Mat4.create();
  const bikeProj = Mat4.create();
  const bikeModel = Mat4.create();
  const bikeMVP = Mat4.create();

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);

  return function renderScene(now, tSec) {
      const atm = getAtmosphere(state.timeOfDay);
      const aspect = canvas.width / Math.max(1, canvas.height);

      // Dynamic FOV punch with velocity + aero tuck
      const speedNorm = clamp(Math.max(0, state.speed) / 24, 0, 1);
      const fovDeg = state.started ? (62 + speedNorm * 16 + state.tuck * 5) : 56;
      Mat4.perspective(projMat, fovDeg * DEG, aspect, 0.12, 1100.0);

      // Camera position & orientation (live slow orbit on title screen!)
      let camPos, lookDir, headRoll = 0;
      if (!state.started) {
        const orbit = Math.sin(tSec * 0.14) * 0.24;
        const baseY = sampleHeight(0, 0);
        camPos = [Math.sin(tSec * 0.14) * 0.8, baseY + 1.56, 2.2];
        lookDir = [Math.sin(orbit), -0.09, -Math.cos(orbit)];
      } else {
        // Tactile out-of-saddle pedal bob + road vibration + aero tuck lowering
        const bobAmp = state.grounded ? clamp(Math.abs(state.speed) / 10, 0, 1) * (state.sprint ? 0.048 : 0.020) : 0;
        const bobY = Math.sin(state.pedalPhase * 2) * bobAmp + state.forkComp * 0.55;
        const bobX = Math.sin(state.pedalPhase) * bobAmp * 0.85;
        const eyeH = lerp(1.56, 1.32, state.tuck);
        const rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw);
        camPos = [state.x + rx * bobX, state.y + eyeH + bobY, state.z + rz * bobX];

        const totYaw = state.yaw + state.lookYaw;
        const cp = Math.cos(state.lookPitch), sp = Math.sin(state.lookPitch);
        lookDir = [-Math.sin(totYaw) * cp, sp, -Math.cos(totYaw) * cp];
        headRoll = state.lean * 0.72 + Math.sin(state.pedalPhase) * (state.sprint ? 0.024 : 0.008);
      }

      const up = [Math.sin(headRoll) * Math.cos(state.yaw), Math.cos(headRoll), -Math.sin(headRoll) * Math.sin(state.yaw)];
      Mat4.lookAt(viewMat, camPos, [camPos[0] + lookDir[0], camPos[1] + lookDir[1], camPos[2] + lookDir[2]], up);
      Mat4.multiply(vpMat, projMat, viewMat);

      // Rotation-only view matrix for sky dome
      viewRotMat.set(viewMat);
      viewRotMat[12] = 0; viewRotMat[13] = 0; viewRotMat[14] = 0;

      // Dynamic handlebar headlamp origin & beam vector
      const lightOn = state.lightOn && state.started ? 1.0 : 0.0;
      const fdx = -Math.sin(state.yaw), fdz = -Math.cos(state.yaw);
      const lightPos = [camPos[0] + fdx * 0.65, camPos[1] - 0.3, camPos[2] + fdz * 0.65];
      const lightDir = [fdx, -0.22, fdz];

      gl.clearColor(atm.horizon[0], atm.horizon[1], atm.horizon[2], 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // ---------- PASS 1: SKY DOME ----------
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(progSky.prog);
      gl.uniformMatrix4fv(progSky.u.uViewRot, false, viewRotMat);
      gl.uniformMatrix4fv(progSky.u.uProj, false, projMat);
      gl.uniform3fv(progSky.u.uSunDir, atm.sunDir);
      gl.uniform3fv(progSky.u.uZenithColor, atm.zenith);
      gl.uniform3fv(progSky.u.uHorizonColor, atm.horizon);
      gl.uniform3fv(progSky.u.uSunColor, atm.sunColor);
      gl.uniform1f(progSky.u.uNight, atm.nightAmt);
      gl.uniform1f(progSky.u.uTime, tSec);
      gl.bindVertexArray(skyVAO.vao);
      gl.drawElements(gl.TRIANGLES, skyVAO.count, gl.UNSIGNED_SHORT, 0);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);

      // ---------- PASS 2: CHUNKED TERRAIN ----------
      gl.useProgram(progTerrain.prog);
      gl.uniformMatrix4fv(progTerrain.u.uVP, false, vpMat);
      gl.uniform3fv(progTerrain.u.uCamPos, camPos);
      gl.uniform3fv(progTerrain.u.uSunDir, atm.sunDir);
      gl.uniform3fv(progTerrain.u.uSunColor, atm.sunColor);
      gl.uniform3fv(progTerrain.u.uAmbient, atm.ambient);
      gl.uniform3fv(progTerrain.u.uHorizonColor, atm.horizon);
      gl.uniform1f(progTerrain.u.uFogDensity, atm.fogDensity);
      gl.uniform1f(progTerrain.u.uLightOn, lightOn);
      gl.uniform3fv(progTerrain.u.uLightPos, lightPos);
      gl.uniform3fv(progTerrain.u.uLightDir, lightDir);
      gl.uniform1f(progTerrain.u.uTime, tSec);

      // Aggregate visible chunk prop lists & water chunks
      const batch = { pine:[], broadleaf:[], rock:[], cottage:[], windmill:[], post:[], rail:[], tuft:[], gate:[], ramp:[], cairn:[] };
      const waterChunks = [];
      const activeMills = [];
      const fwdXZx = lookDir[0], fwdXZz = lookDir[2];

      for (const ch of chunks.values()) {
        // Cheap radial behind-camera cull
        const cx = ch.ox + CHUNK_SIZE * 0.5 - camPos[0];
        const cz = ch.oz + CHUNK_SIZE * 0.5 - camPos[2];
        const dist = Math.hypot(cx, cz);
        if (dist > CHUNK_SIZE * 1.4 && (cx * fwdXZx + cz * fwdXZz) < -CHUNK_SIZE * 0.75) continue;

        gl.bindVertexArray(ch.vao);
        gl.drawElements(gl.TRIANGLES, ch.count, gl.UNSIGNED_SHORT, 0);

        if (ch.waterVAO) waterChunks.push(ch);
        for (const k of Object.keys(batch)) {
          const arr = ch.props[k];
          if (!arr.length) continue;
          // Only render grass tufts close to the rider for ultra-clean FPS
          if (k === 'tuft' && dist > 155) continue;
          for (let i = 0; i < arr.length; i++) batch[k].push(arr[i]);
        }
        for (const m of ch.windmills) activeMills.push(m);
      }

      // ---------- PASS 3: INSTANCED WORLD PROPS ----------
      gl.useProgram(progInst.prog);
      gl.uniformMatrix4fv(progInst.u.uVP, false, vpMat);
      gl.uniform3fv(progInst.u.uCamPos, camPos);
      gl.uniform3fv(progInst.u.uSunDir, atm.sunDir);
      gl.uniform3fv(progInst.u.uSunColor, atm.sunColor);
      gl.uniform3fv(progInst.u.uAmbient, atm.ambient);
      gl.uniform3fv(progInst.u.uHorizonColor, atm.horizon);
      gl.uniform1f(progInst.u.uFogDensity, atm.fogDensity);
      gl.uniform1f(progInst.u.uNight, atm.nightAmt);
      gl.uniform1f(progInst.u.uLightOn, lightOn);
      gl.uniform3fv(progInst.u.uLightPos, lightPos);
      gl.uniform3fv(progInst.u.uLightDir, lightDir);
      gl.uniform1f(progInst.u.uTime, tSec);

      for (const k of Object.keys(batch)) {
        drawInstancedBatch(k, batch[k], atm, vpMat, camPos, lightPos, lightDir, tSec);
      }

      // Rotating Windmill Sails
      for (const m of activeMills) {
        const mm = Mat4.create();
        Mat4.translate(mm, mm, m.x + Math.sin(m.yaw)*1.5*m.s, m.y, m.z + Math.cos(m.yaw)*1.5*m.s);
        Mat4.rotateY(mm, mm, m.yaw);
        Mat4.rotateZ(mm, mm, tSec * 0.52);
        // Draw via bike shader quickly (single draw!)
        const mvpM = Mat4.create();
        Mat4.multiply(mvpM, vpMat, mm);
        gl.useProgram(progBike.prog);
        gl.uniformMatrix4fv(progBike.u.uMVP, false, mvpM);
        gl.uniformMatrix4fv(progBike.u.uModel, false, mm);
        gl.uniform3fv(progBike.u.uSunDir, atm.sunDir);
        gl.uniform3fv(progBike.u.uSunColor, atm.sunColor);
        gl.uniform3fv(progBike.u.uAmbient, atm.ambient);
        gl.uniform1f(progBike.u.uUseTex, 0.0);
        gl.uniform1f(progBike.u.uNight, atm.nightAmt);
        gl.bindVertexArray(PROP_MESH.windmillBlades.vao);
        gl.drawElements(gl.TRIANGLES, PROP_MESH.windmillBlades.count, gl.UNSIGNED_INT, 0);
      }

      // ---------- PASS 4: TRANSLUCENT ANIMATED WATER ----------
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(progWater.prog);
      gl.uniformMatrix4fv(progWater.u.uVP, false, vpMat);
      gl.uniform3fv(progWater.u.uCamPos, camPos);
      gl.uniform3fv(progWater.u.uSunDir, atm.sunDir);
      gl.uniform3fv(progWater.u.uSunColor, atm.sunColor);
      gl.uniform3fv(progWater.u.uZenithColor, atm.zenith);
      gl.uniform3fv(progWater.u.uHorizonColor, atm.horizon);
      gl.uniform1f(progWater.u.uFogDensity, atm.fogDensity);
      gl.uniform1f(progWater.u.uTime, tSec);
      for (const ch of waterChunks) {
        gl.bindVertexArray(ch.waterVAO);
        gl.drawElements(gl.TRIANGLES, ch.waterCount, gl.UNSIGNED_SHORT, 0);
      }

      // ---------- PASS 5: GOLDEN DISCOVERY BEACON SHAFTS ----------
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(progBeam.prog);
      gl.uniformMatrix4fv(progBeam.u.uVP, false, vpMat);
      for (const lm of LANDMARKS) {
        if (lm.id === 'valley') continue;
        const d = Math.hypot(lm.x - camPos[0], lm.z - camPos[2]);
        if (d > 820) continue;
        const y = sampleHeight(lm.x, lm.z);
        gl.uniform3f(progBeam.u.uOffset, lm.x, y, lm.z);
        gl.uniform3f(progBeam.u.uScale, lm.found ? 1.0 : 1.85, lm.found ? 36 : 95, lm.found ? 1.0 : 1.85);
        gl.uniform3fv(progBeam.u.uColor, lm.found ? [0.42, 0.92, 0.72] : [1.0, 0.78, 0.34]);
        gl.uniform1f(progBeam.u.uAlpha, (lm.found ? 0.14 : 0.28) * (0.85 + 0.15 * Math.sin(tSec * 2.2)));
        gl.bindVertexArray(beamMesh.vao);
        gl.drawElements(gl.TRIANGLES, beamMesh.count, gl.UNSIGNED_INT, 0);
      }
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
      gl.disable(gl.BLEND);

      // ---------- PASS 6: FIRST-PERSON BICYCLE COCKPIT (Depth-Cleared Overlay!) ----------
      if (state.started) {
        gl.clear(gl.DEPTH_BUFFER_BIT);
        Mat4.perspective(bikeProj, 60 * DEG, aspect, 0.04, 6.0);
        gl.useProgram(progBike.prog);
        gl.uniform3fv(progBike.u.uSunDir, atm.sunDir);
        gl.uniform3fv(progBike.u.uSunColor, atm.sunColor);
        gl.uniform3fv(progBike.u.uAmbient, atm.ambient);
        gl.uniform1f(progBike.u.uNight, atm.nightAmt);

        // Subtle cockpit sway opposite to free-look so turning your head looks AWAY from the bars naturally!
        const pedSway = state.sprint ? Math.sin(state.pedalPhase) * 0.075 : Math.sin(state.pedalPhase) * 0.02;
        const tuckOff = state.tuck * 0.085;
        Mat4.identity(bikeModel);
        Mat4.rotateX(bikeModel, bikeModel, -state.lookPitch * 0.92);
        Mat4.rotateY(bikeModel, bikeModel, -state.lookYaw * 0.96);
        Mat4.translate(bikeModel, bikeModel, 0, 0.04 + tuckOff - state.forkComp * 0.35, -0.04 + state.tuck * 0.07);
        Mat4.rotateZ(bikeModel, bikeModel, pedSway - state.lean * 0.32);
        Mat4.rotateY(bikeModel, bikeModel, state.steer * 0.42);
        Mat4.multiply(bikeMVP, bikeProj, bikeModel);

        // Main handlebars, stem, grips, cables, headlamp, bell, GPS body, fork stanchions
        gl.uniform1f(progBike.u.uUseTex, 0.0);
        gl.uniformMatrix4fv(progBike.u.uMVP, false, bikeMVP);
        gl.uniformMatrix4fv(progBike.u.uModel, false, bikeModel);
        gl.bindVertexArray(bikeFrameMesh.vao);
        gl.drawElements(gl.TRIANGLES, bikeFrameMesh.count, gl.UNSIGNED_INT, 0);

        // Articulated brake levers squeezing when braking
        const leverM = Mat4.create();
        Mat4.translate(leverM, bikeModel, 0, 0, state.brake * 0.018);
        Mat4.multiply(bikeMVP, bikeProj, leverM);
        gl.uniformMatrix4fv(progBike.u.uMVP, false, bikeMVP);
        gl.uniformMatrix4fv(progBike.u.uModel, false, leverM);
        gl.bindVertexArray(bikeLeversMesh.vao);
        gl.drawElements(gl.TRIANGLES, bikeLeversMesh.count, gl.UNSIGNED_INT, 0);

        // Telescoping fork lowers compressing with terrain bumps & jump landings
        const forkM = Mat4.create();
        Mat4.translate(forkM, bikeModel, 0, -state.forkComp * 0.85, state.forkComp * 0.42);
        Mat4.multiply(bikeMVP, bikeProj, forkM);
        gl.uniformMatrix4fv(progBike.u.uMVP, false, bikeMVP);
        gl.uniformMatrix4fv(progBike.u.uModel, false, forkM);
        gl.bindVertexArray(bikeForkLowerMesh.vao);
        gl.drawElements(gl.TRIANGLES, bikeForkLowerMesh.count, gl.UNSIGNED_INT, 0);

        // Spinning front wheel (knobby tire, rim, disc rotor, radial spokes!)
        const wheelM = Mat4.create();
        Mat4.translate(wheelM, forkM, 0, -0.92, -0.69);
        Mat4.rotateX(wheelM, wheelM, -state.wheelRot);
        Mat4.multiply(bikeMVP, bikeProj, wheelM);
        gl.uniformMatrix4fv(progBike.u.uMVP, false, bikeMVP);
        gl.uniformMatrix4fv(progBike.u.uModel, false, wheelM);
        gl.bindVertexArray(bikeWheelMesh.vao);
        gl.drawElements(gl.TRIANGLES, bikeWheelMesh.count, gl.UNSIGNED_INT, 0);

        // Live stem-mounted GPS bike computer display!
        updateGpsScreen(now, Math.max(0, state.speed * 3.6), state.gear, state.autoGear, state.slope, state.distance / 1000, atm.nightAmt);
        const gpsM = Mat4.create();
        Mat4.translate(gpsM, bikeModel, 0, -0.259, -0.638);
        Mat4.rotateX(gpsM, gpsM, -1.55);
        Mat4.multiply(bikeMVP, bikeProj, gpsM);
        gl.uniformMatrix4fv(progBike.u.uMVP, false, bikeMVP);
        gl.uniformMatrix4fv(progBike.u.uModel, false, gpsM);
        gl.uniform1f(progBike.u.uUseTex, 1.0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, gpsTex);
        gl.uniform1i(progBike.u.uTex, 0);
        gl.bindVertexArray(gpsScreenMesh.vao);
        gl.drawElements(gl.TRIANGLES, gpsScreenMesh.count, gl.UNSIGNED_INT, 0);
      }

  };
}
