// Gamepad API polling with deadzones, analog steering/triggers, and edge-triggered actions.
const DEADZONE = 0.14;

function applyDeadzone(v) {
  if (Math.abs(v) < DEADZONE) return 0;
  return (Math.abs(v) - DEADZONE) / (1 - DEADZONE) * Math.sign(v);
}

function btnVal(gp, i) {
  const b = gp.buttons[i];
  return b ? (typeof b.value === 'number' ? b.value : (b.pressed ? 1 : 0)) : 0;
}

function btnPressed(gp, i) {
  const b = gp.buttons[i];
  return !!(b && b.pressed);
}

export function createGamepadReader() {
  const prevButtons = [];
  const out = {
    connected: false,
    steer: 0,
    throttle: 0,
    brake: 0,
    sprint: false,
    tuck: false,
    hop: false,
    lookX: 0,
    lookY: 0,
  };

  function justPressed(gp, i) {
    const now = btnPressed(gp, i);
    const was = !!prevButtons[i];
    return now && !was;
  }

  return function pollGamepad(actions, onLook) {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) {
      out.connected = false;
      out.steer = 0; out.throttle = 0; out.brake = 0;
      out.sprint = false; out.tuck = false; out.hop = false;
      return out;
    }

    const pads = navigator.getGamepads();
    let gp = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) { gp = pads[i]; break; }
    }

    if (!gp) {
      out.connected = false;
      out.steer = 0; out.throttle = 0; out.brake = 0;
      out.sprint = false; out.tuck = false; out.hop = false;
      prevButtons.length = 0;
      return out;
    }

    out.connected = true;
    // Left stick X (left = +1, right = -1 to match keyboard steering convention)
    const lx = applyDeadzone(gp.axes[0] || 0);
    const dpadLeft = btnPressed(gp, 14) ? 1 : 0;
    const dpadRight = btnPressed(gp, 15) ? -1 : 0;
    out.steer = dpadLeft || dpadRight || -lx;

    // Triggers (RT=7, LT=6) with face-button fallbacks (A=0 pedal, X=2 brake)
    out.throttle = Math.max(btnVal(gp, 7), btnPressed(gp, 0) ? 1 : 0);
    out.brake = Math.max(btnVal(gp, 6), btnPressed(gp, 2) ? 1 : 0);
    out.sprint = btnPressed(gp, 3) || btnPressed(gp, 10); // Y or L3
    out.tuck = btnPressed(gp, 12) || btnPressed(gp, 13);  // D-pad up/down
    out.hop = btnPressed(gp, 1);                          // B

    // Right stick free look
    out.lookX = applyDeadzone(gp.axes[2] || 0);
    out.lookY = applyDeadzone(gp.axes[3] || 0);
    if ((out.lookX !== 0 || out.lookY !== 0) && onLook) {
      onLook(out.lookX, out.lookY);
    }

    // Edge-triggered actions
    if (actions) {
      if (justPressed(gp, 4)) actions.shiftGear(-1);         // LB
      if (justPressed(gp, 5)) actions.shiftGear(1);          // RB
      if (justPressed(gp, 8)) actions.toggleMap();           // View/Back
      if (justPressed(gp, 9) && actions.toggleCamera) actions.toggleCamera(); // Menu/Start
      if (justPressed(gp, 11)) actions.ringBell();           // R3
      if (justPressed(gp, 13) && !out.throttle) actions.toggleLight(); // harmless quick tap when stopped
    }

    for (let i = 0; i < gp.buttons.length; i++) {
      prevButtons[i] = btnPressed(gp, i);
    }
    return out;
  };
}
