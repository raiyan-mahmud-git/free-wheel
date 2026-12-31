import { DEG, clamp, lerp, Mat4 } from '../core/math.js';
import { prevState, interpolatePose } from '../core/state.js';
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

      // Aggregate visible chunk prop lists & water chunks
      const batch = { pine:[], broadleaf:[], rock:[], cottage:[], windmill:[], post:[], rail:[], tuft:[], gate:[], ramp:[], cairn:[] };
      waterChunks.length = 0;
      activeMills.length = 0;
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
      gl.uniform1f(progInst.u.uSpinZ, 0.0);

      for (const k of Object.keys(batch)) {
        drawInstancedBatch(k, batch[k], atm, vpMat, camPos, lightPos, lightDir, tSec);
      }

      // Rotating Windmill Sails (drawn with world-prop shader so lighting, fog, and yaw match tower)
      if (activeMills.length) {
        const sailList = [];
        for (const m of activeMills) {
          // Match instVS local +Z -> (-sin(yaw), 0, cos(yaw))
          sailList.push({
            x: m.x - Math.sin(m.yaw) * 1.5 * m.s,
            y: m.y,
            z: m.z + Math.cos(m.yaw) * 1.5 * m.s,
            s: m.s,
            yaw: m.yaw,
            sway: 0,
            tint: [1, 1, 1],
          });
        }
        gl.uniform1f(progInst.u.uSpinZ, tSec * 0.52);
        drawInstancedBatch('windmillBlades', sailList, atm, vpMat, camPos, lightPos, lightDir, tSec);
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
