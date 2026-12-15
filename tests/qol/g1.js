(() => { const G = __G, R = {}; const P = G.player;
  // a mocked pad: left stick forward, RT held
  const pad = { connected: true, axes: [0, -1, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  navigator.getGamepads = () => [pad];
  const z0 = P.pos.z, x0 = P.pos.x; __step(20, 0.05, false);
  R.moved = +Math.hypot(P.pos.x - x0, P.pos.z - z0).toFixed(2); R.usingPad = G.usingPad; R.keyW = G.keys.KeyW;
  pad.axes = [0, 0, 1, 0]; const yaw0 = P.yaw; __step(10, 0.05, false); R.turned = +(P.yaw - yaw0).toFixed(2);
  pad.axes = [0, 0, 0, 0]; pad.buttons[7] = { pressed: true, value: 1 }; __step(2, 0.05, false); R.swing = P.swingT > 0 || P.atkHold >= 0 || P.pendingHit > 0; pad.buttons[7] = { pressed: false, value: 0 }; __step(12, 0.05, false);
  pad.buttons[6] = { pressed: true, value: 1 }; __step(3, 0.05, false); R.blocking = P.blocking; pad.buttons[6] = { pressed: false, value: 0 }; __step(3, 0.05, false);
  R.prompt = document.querySelector('#abilities .shout .k').textContent;
  pad.buttons[8] = { pressed: true, value: 1 }; __step(2, 0.05, false); R.mapUi = [G.ui, !!document.getElementById('mapcv')]; pad.buttons[8] = { pressed: false, value: 0 };
  __step(2, 0.05, false); pad.buttons[1] = { pressed: true, value: 1 }; __step(2, 0.05, false); R.afterB = G.ui; pad.buttons[1] = { pressed: false, value: 0 };
  navigator.getGamepads = () => []; __step(2, 0.05, false); G.ui = null; G.locked = true;
  // full map: right-click pins, click on a known place travels
  G.flags.discovered.brindleford = true; const L = __mods.EXT; __mods.UI.openJournal('map');
  const cv = document.getElementById('mapcv'), r = cv.getBoundingClientRect();
  const ev = (type, x, y, button = 0) => cv.dispatchEvent(new MouseEvent(type, { clientX: r.left + x * r.width, clientY: r.top + y * r.height, button, buttons: type === 'mousemove' ? 0 : 1, bubbles: true, cancelable: true }));
  ev('contextmenu', 0.3, 0.3, 2); R.pins = __mods.map.mapPins().length; ev('contextmenu', 0.3, 0.3, 2); R.pinsAfterLift = __mods.map.mapPins().length;
  cv.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true })); R.zoom = +__mods.map.view.zoom.toFixed(2);
  __mods.map.view.zoom = 1; __mods.map.drawMap();
  for (const e of [...G.enemies]) e.state = 'idle';
  const loc = Object.keys(G.flags.discovered).find(k => k !== 'ashvale' && G.flags.discovered[k]); R.loc = loc;
  return R; })()
