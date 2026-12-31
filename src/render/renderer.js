import { DEG, clamp, lerp, Mat4 } from '../core/math.js';
import { extractFrustumPlanes, isAABBInFrustum } from '../core/frustum.js';
import { prevState, interpolatePose } from '../core/state.js';
import { sampleHeight } from '../world/terrain.js';
import { LANDMARKS } from '../world/landmarks.js';
import {
  CHUNK_SIZE,
  PROP_TYPES,
  chunks,
  initChunkResources,
  getSharedTerrainIBs,
  computeChunkStitchMask,
} from '../world/chunks.js';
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
  initChunkResources(gl, PROP_MESH);
  const {
    bikeFrameMesh,
    bikeLeversMesh,
    bikeForkLowerMesh,
    bikeWheelMesh,
    gpsScreenMesh,
    gpsTex,
    updateGpsScreen,
  } = createBikeResources(gl, () => state.yaw);

  // Reusable single-instance scratch buffer for rotating windmill sails (zero per-frame allocs)
  const sailPos = new Float32Array(4);
  const sailRot = new Float32Array(2);
  const sailTint = new Float32Array([1, 1, 1]);
  const visibleChunks = [];
  const visibleDists = [];
  const frustumPlanes = new Float32Array(24);

  const projMat = Mat4.create();
  const viewMat = Mat4.create();
  const viewRotMat = Mat4.create();
  const vpMat = Mat4.create();
  const bikeProj = Mat4.create();
  const bikeModel = Mat4.create();
  const bikeMVP = Mat4.create();
  const leverM = Mat4.create();
  const forkM = Mat4.create();
  const wheelM = Mat4.create();
  const gpsM = Mat4.create();
  const camPos = [0, 0, 0];
  const lookDir = [0, 0, -1];
  const lookTarget = [0, 0, 0];
  const upVec = [0, 1, 0];
  const lightPos = [0, 0, 0];
  const lightDir = [0, -0.22, -1];
  const renderPose = {
    x: state.x, y: state.y, z: state.z, speed: state.speed, yaw: state.yaw,
    steer: state.steer, lean: state.lean, lookYaw: state.lookYaw, lookPitch: state.lookPitch,
    tuck: state.tuck, forkComp: state.forkComp, brake: state.brake,
    wheelRot: state.wheelRot, pedalPhase: state.pedalPhase,
  };
  const waterChunks = [];
  const activeMills = [];

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);

  return function renderScene(now, tSec, alpha = 1) {
      interpolatePose(prevState, state, alpha, renderPose);
      const atm = getAtmosphere(state.timeOfDay);
      const aspect = canvas.width / Math.max(1, canvas.height);

      // Dynamic FOV punch with velocity + aero tuck
      const speedNorm = clamp(Math.max(0, renderPose.speed) / 24, 0, 1);
      const fovDeg = state.started ? (62 + speedNorm * 16 + renderPose.tuck * 5) : 56;
      Mat4.perspective(projMat, fovDeg * DEG, aspect, 0.12, 1100.0);

      // Camera position & orientation (live slow orbit on title screen!)
      let headRoll = 0, rollYaw = 0;
      if (!state.started) {
        const orbit = Math.sin(tSec * 0.14) * 0.24;
        const baseY = sampleHeight(0, 0);
        camPos[0] = Math.sin(tSec * 0.14) * 0.8;
        camPos[1] = baseY + 1.56;
        camPos[2] = 2.2;
        lookDir[0] = Math.sin(orbit);
        lookDir[1] = -0.09;
        lookDir[2] = -Math.cos(orbit);
      } else {
        // Tactile out-of-saddle pedal bob + road vibration + aero tuck lowering
        const bobAmp = state.grounded ? clamp(Math.abs(renderPose.speed) / 10, 0, 1) * (state.sprint ? 0.048 : 0.020) : 0;
        const bobY = Math.sin(renderPose.pedalPhase * 2) * bobAmp + renderPose.forkComp * 0.55;
        const bobX = Math.sin(renderPose.pedalPhase) * bobAmp * 0.85;
        const eyeH = lerp(1.56, 1.32, renderPose.tuck);
        const rx = Math.cos(renderPose.yaw), rz = -Math.sin(renderPose.yaw);
        camPos[0] = renderPose.x + rx * bobX;
        camPos[1] = renderPose.y + eyeH + bobY;
        camPos[2] = renderPose.z + rz * bobX;

        const totYaw = renderPose.yaw + renderPose.lookYaw;
        rollYaw = totYaw;
        const cp = Math.cos(renderPose.lookPitch), sp = Math.sin(renderPose.lookPitch);
        lookDir[0] = -Math.sin(totYaw) * cp;
        lookDir[1] = sp;
        lookDir[2] = -Math.cos(totYaw) * cp;
        headRoll = renderPose.lean * 0.72 + Math.sin(renderPose.pedalPhase) * (state.sprint ? 0.024 : 0.008);
      }

      upVec[0] = Math.sin(headRoll) * Math.cos(rollYaw);
      upVec[1] = Math.cos(headRoll);
      upVec[2] = -Math.sin(headRoll) * Math.sin(rollYaw);
      lookTarget[0] = camPos[0] + lookDir[0];
      lookTarget[1] = camPos[1] + lookDir[1];
      lookTarget[2] = camPos[2] + lookDir[2];
      Mat4.lookAt(viewMat, camPos, lookTarget, upVec);
      Mat4.multiply(vpMat, projMat, viewMat);

      // Rotation-only view matrix for sky dome
      viewRotMat.set(viewMat);
      viewRotMat[12] = 0; viewRotMat[13] = 0; viewRotMat[14] = 0;

      // Dynamic handlebar headlamp origin & beam vector
      const lightOn = state.lightOn && state.started ? 1.0 : 0.0;
      const fdx = -Math.sin(renderPose.yaw), fdz = -Math.cos(renderPose.yaw);
      lightPos[0] = camPos[0] + fdx * 0.65;
      lightPos[1] = camPos[1] - 0.3;
      lightPos[2] = camPos[2] + fdz * 0.65;
      lightDir[0] = fdx;
      lightDir[1] = -0.22;
      lightDir[2] = fdz;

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

      // Gather visible chunks using real AABB frustum culling
      visibleChunks.length = 0;
      visibleDists.length = 0;
      waterChunks.length = 0;
      activeMills.length = 0;
      extractFrustumPlanes(vpMat, frustumPlanes);
      const sharedIBs = getSharedTerrainIBs();

      for (const ch of chunks.values()) {
        // Pad AABB vertically for tall trees/windmills/waves so props never pop at edges
        const minY = ch.waterVAO ? Math.min(ch.minY, -0.5) : ch.minY - 1;
        const maxY = ch.maxY + (ch.windmills.length ? 18 : 10);
        if (!isAABBInFrustum(frustumPlanes, ch.ox - 2, minY, ch.oz - 2, ch.ox + CHUNK_SIZE + 2, maxY, ch.oz + CHUNK_SIZE + 2)) {
          continue;
        }
        const cx = ch.ox + CHUNK_SIZE * 0.5 - camPos[0];
        const cz = ch.oz + CHUNK_SIZE * 0.5 - camPos[2];
        const dist = Math.hypot(cx, cz);

        gl.bindVertexArray(ch.vao);
        if (ch.lod === 0) {
          const mask = computeChunkStitchMask(ch);
          if (ch.boundMask !== mask) {
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sharedIBs.highIBs[mask]);
            ch.boundMask = mask;
            ch.count = sharedIBs.highCounts[mask];
          }
        }
        gl.drawElements(gl.TRIANGLES, ch.count, gl.UNSIGNED_SHORT, 0);

        visibleChunks.push(ch);
        visibleDists.push(dist);
        if (ch.waterVAO) waterChunks.push(ch);
        for (let i = 0; i < ch.windmills.length; i++) activeMills.push(ch.windmills[i]);
      }

      // ---------- PASS 3: INSTANCED WORLD PROPS (Static per-chunk VAOs!) ----------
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
      gl.uniform1f(progInst.u.uSpinZ, 0.0);

      for (let ci = 0; ci < visibleChunks.length; ci++) {
        const ch = visibleChunks[ci];
        const dist = visibleDists[ci];
        const pVAOs = ch.propVAOs;
        for (let ti = 0; ti < PROP_TYPES.length; ti++) {
          const k = PROP_TYPES[ti];
          const p = pVAOs[k];
          if (!p) continue;
          if (k === 'tuft' && dist > 155) continue;
          gl.bindVertexArray(p.vao);
          gl.drawElementsInstanced(gl.TRIANGLES, p.indexCount, gl.UNSIGNED_INT, 0, p.count);
        }
      }

      // Rotating Windmill Sails (drawn with world-prop shader so lighting, fog, and yaw match tower)
      if (activeMills.length) {
        const mesh = PROP_MESH.windmillBlades;
        const bufs = INST_BUFS.windmillBlades;
        gl.uniform1f(progInst.u.uSpinZ, tSec * 0.52);
        gl.bindVertexArray(mesh.vao);
        for (let i = 0; i < activeMills.length; i++) {
          const m = activeMills[i];
          sailPos[0] = m.x - Math.sin(m.yaw) * 1.5 * m.s;
          sailPos[1] = m.y;
          sailPos[2] = m.z + Math.cos(m.yaw) * 1.5 * m.s;
          sailPos[3] = m.s;
          sailRot[0] = m.yaw;
          sailRot[1] = 0;
          gl.bindBuffer(gl.ARRAY_BUFFER, bufs.posBuf);
          gl.bufferData(gl.ARRAY_BUFFER, sailPos, gl.DYNAMIC_DRAW);
          gl.bindBuffer(gl.ARRAY_BUFFER, bufs.rotBuf);
          gl.bufferData(gl.ARRAY_BUFFER, sailRot, gl.DYNAMIC_DRAW);
          gl.bindBuffer(gl.ARRAY_BUFFER, bufs.tintBuf);
          gl.bufferData(gl.ARRAY_BUFFER, sailTint, gl.DYNAMIC_DRAW);
          gl.drawElementsInstanced(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0, 1);
        }
        gl.uniform1f(progInst.u.uSpinZ, 0.0);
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
        const pedSway = state.sprint ? Math.sin(renderPose.pedalPhase) * 0.075 : Math.sin(renderPose.pedalPhase) * 0.02;
        const tuckOff = renderPose.tuck * 0.085;
        Mat4.identity(bikeModel);
        Mat4.rotateX(bikeModel, bikeModel, -renderPose.lookPitch * 0.92);
        Mat4.rotateY(bikeModel, bikeModel, -renderPose.lookYaw * 0.96);
        Mat4.translate(bikeModel, bikeModel, 0, 0.04 + tuckOff - renderPose.forkComp * 0.35, -0.04 + renderPose.tuck * 0.07);
        Mat4.rotateZ(bikeModel, bikeModel, pedSway - renderPose.lean * 0.32);
        Mat4.rotateY(bikeModel, bikeModel, renderPose.steer * 0.42);
        Mat4.multiply(bikeMVP, bikeProj, bikeModel);

        // Main handlebars, stem, grips, cables, headlamp, bell, GPS body, fork stanchions
        gl.uniform1f(progBike.u.uUseTex, 0.0);
        gl.uniformMatrix4fv(progBike.u.uMVP, false, bikeMVP);
        gl.uniformMatrix4fv(progBike.u.uModel, false, bikeModel);
        gl.bindVertexArray(bikeFrameMesh.vao);
        gl.drawElements(gl.TRIANGLES, bikeFrameMesh.count, gl.UNSIGNED_INT, 0);

        // Articulated brake levers squeezing when braking
        Mat4.translate(leverM, bikeModel, 0, 0, renderPose.brake * 0.018);
        Mat4.multiply(bikeMVP, bikeProj, leverM);
        gl.uniformMatrix4fv(progBike.u.uMVP, false, bikeMVP);
        gl.uniformMatrix4fv(progBike.u.uModel, false, leverM);
        gl.bindVertexArray(bikeLeversMesh.vao);
        gl.drawElements(gl.TRIANGLES, bikeLeversMesh.count, gl.UNSIGNED_INT, 0);

        // Telescoping fork lowers compressing with terrain bumps & jump landings
        Mat4.translate(forkM, bikeModel, 0, -renderPose.forkComp * 0.85, renderPose.forkComp * 0.42);
        Mat4.multiply(bikeMVP, bikeProj, forkM);
        gl.uniformMatrix4fv(progBike.u.uMVP, false, bikeMVP);
        gl.uniformMatrix4fv(progBike.u.uModel, false, forkM);
        gl.bindVertexArray(bikeForkLowerMesh.vao);
        gl.drawElements(gl.TRIANGLES, bikeForkLowerMesh.count, gl.UNSIGNED_INT, 0);

        // Spinning front wheel (knobby tire, rim, disc rotor, radial spokes!)
        Mat4.translate(wheelM, forkM, 0, -0.92, -0.69);
        Mat4.rotateX(wheelM, wheelM, -renderPose.wheelRot);
        Mat4.multiply(bikeMVP, bikeProj, wheelM);
        gl.uniformMatrix4fv(progBike.u.uMVP, false, bikeMVP);
        gl.uniformMatrix4fv(progBike.u.uModel, false, wheelM);
        gl.bindVertexArray(bikeWheelMesh.vao);
        gl.drawElements(gl.TRIANGLES, bikeWheelMesh.count, gl.UNSIGNED_INT, 0);

        // Live stem-mounted GPS bike computer display!
        updateGpsScreen(now, Math.max(0, renderPose.speed * 3.6), state.gear, state.autoGear, state.slope, state.distance / 1000, atm.nightAmt);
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
